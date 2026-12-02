import {
  aggregatePassport,
  passportRulesFromConfig,
  type TapeidConfig,
  type PaymentChainInfo,
  type StampTransfer,
  type TokenMetadata,
  type PassportAggregate,
} from '@tapeid/core';
import type { Address } from 'viem';
import type { TapeidDeps, PaymentBinding, StoredPaymentTransfer } from '../deps.js';

/**
 * The payment-stamp indexer: turns bound payment addresses into published
 * passport stats.
 *
 * Refresh model is SWR, same as genesisCover: a cache entry per name, refreshed
 * by a single-flight promise when it expires (config/payments.json
 * freshSeconds). No setInterval anywhere — a refresh happens either when
 * someone asks for a stale passport (lazy) or during the boot sweep. A scan
 * failure serves the last good aggregate with stale: true rather than an error,
 * so an RPC hiccup cannot blank published stats.
 */
export interface PassportSnapshot {
  binding: PaymentBinding | null;
  /** Most recent binding even when unbound, so the passport can say "was bound". */
  latest: PaymentBinding | null;
  aggregate: PassportAggregate | null;
  /** True when the last refresh attempt failed and this is the previous value. */
  stale: boolean;
  scannedAt: number | null;
}

export interface PassportIndexer {
  getPassport(normalized: string): Promise<PassportSnapshot>;
  /** Best-effort refresh of every active binding; used at boot. */
  sweepAll(): Promise<void>;
}

export interface PassportIndexerOptions {
  config: TapeidConfig;
  deps: TapeidDeps;
}

interface CacheEntry {
  snapshot: PassportSnapshot;
  expiresAt: number;
  refresh?: Promise<PassportSnapshot>;
}

const SWEEP_BATCH = 5;

export function createPassportIndexer(options: PassportIndexerOptions): PassportIndexer {
  const { config, deps } = options;
  const rules = config.payments ? passportRulesFromConfig(config.payments) : null;
  const chains: PaymentChainInfo[] = config.chains.payments?.chains ?? [];
  const tokens: Record<string, TokenMetadata> = Object.fromEntries(
    chains.map((chain) => [
      chain.token.toLowerCase(),
      { decimals: chain.decimals, usdPerToken: chain.usdPerToken },
    ]),
  );
  const freshMs = (config.payments?.freshSeconds ?? 300) * 1000;

  const cache = new Map<string, CacheEntry>();

  function explorerUrl(chainId: number, txHash: string): string | undefined {
    const chain = chains.find((candidate) => candidate.chainId === chainId);
    return chain?.explorer ? `${chain.explorer}/tx/${txHash}` : undefined;
  }

  function toStampTransfers(rows: StoredPaymentTransfer[]): StampTransfer[] {
    return rows.map((row) => ({
      chainId: row.chainId,
      txHash: row.txHash,
      logIndex: row.logIndex,
      from: row.from.toLowerCase() as Address,
      to: row.to.toLowerCase() as Address,
      token: row.token.toLowerCase() as Address,
      valueBaseUnits: BigInt(row.valueBaseUnits),
      blockNumber: row.blockNumber,
      timestamp: row.timestamp,
    }));
  }

  /**
   * Scan every configured chain for one binding, from its cursor to the chain
   * head, and persist both the new transfers and the new cursor. Throws on the
   * first chain whose scan fails so the caller can mark the snapshot stale —
   * but only after saving what the other chains found.
   */
  async function refreshBindingScans(binding: PaymentBinding): Promise<void> {
    const scanner = deps.paymentScanner;
    if (!scanner) throw new Error('payment scanner is not configured');
    let failure: unknown = null;
    for (const chain of chains) {
      try {
        const head = await scanner.headBlock(chain.chainId);
        const scan = await deps.paymentScans.ensure(binding.id, chain.chainId, 0);
        // Only transfers after the binding exists count: the API pins the
        // cursor's from_block at head on bind; if it is still at 0 the binding
        // was created by an older path, so pin it now.
        const from = scan.fromBlock === 0 ? head : scan.lastScannedBlock + 1;
        if (scan.fromBlock === 0 && head > 0) {
          // ensure() is a no-op when the row exists, so pin via saveCursor.
          await deps.paymentScans.saveCursor(binding.id, chain.chainId, head, 'ok');
          continue;
        }
        if (from > head) continue;
        const found = await scanner.scanRange({
          chainId: chain.chainId,
          token: chain.token as Address,
          fromAddress: binding.paymentAddress,
          fromBlock: from,
          toBlock: head,
        });
        if (found.length > 0) {
          await deps.paymentTransfers.insertMany(
            binding.id,
            found.map((transfer) => ({ ...transfer, from: binding.paymentAddress })),
          );
        }
        await deps.paymentScans.saveCursor(binding.id, chain.chainId, head, 'ok');
      } catch (error) {
        failure ??= error;
        try {
          await deps.paymentScans.saveCursor(
            binding.id,
            chain.chainId,
            (await deps.paymentScans.get(binding.id, chain.chainId))?.lastScannedBlock ?? 0,
            'error',
            error instanceof Error ? error.message : String(error),
          );
        } catch {
          // Cursor bookkeeping must not mask the scan failure.
        }
      }
    }
    if (failure) throw failure;
  }

  async function aggregateForBinding(binding: PaymentBinding): Promise<PassportAggregate> {
    if (!rules) throw new Error('payments config missing');
    const allNames = await deps.names.listAll();
    const owner = binding.ownerAddress.toLowerCase();
    // Same-owner exclusion: the bound name's owner, and every payment address
    // bound to any of that owner's other names. Cross-wallet self-pay that is
    // never bound to a name is out of reach of honest rules.
    const payerOwnerAddresses = new Set<string>([owner]);
    for (const other of await deps.paymentBindings.listActive()) {
      if (other.ownerAddress.toLowerCase() === owner) {
        payerOwnerAddresses.add(other.paymentAddress.toLowerCase());
      }
    }
    const nameOwnerAddresses = new Set(allNames.map((name) => name.ownerAddress.toLowerCase()));
    const ctx = {
      nameOwnerAddresses,
      whitelist: config.payments?.counterpartyWhitelist ?? [],
      payerOwnerAddresses,
    };
    const result = aggregatePassport(toStampTransfers(await deps.paymentTransfers.listByBinding(binding.id)), ctx, rules, tokens);
    // Attach explorer links to the proofs.
    for (const proof of result.proofs) proof.explorerUrl = explorerUrl(proof.chainId, proof.txHash);
    return result;
  }

  async function buildSnapshot(normalized: string): Promise<PassportSnapshot> {
    const binding = await deps.paymentBindings.findActiveByNormalized(normalized);
    const latest = await deps.paymentBindings.findLatestByNormalized(normalized);
    if (!binding || !rules) {
      return { binding: null, latest, aggregate: null, stale: false, scannedAt: null };
    }
    await refreshBindingScans(binding);
    const aggregate = await aggregateForBinding(binding);
    return { binding, latest, aggregate, stale: false, scannedAt: Date.now() };
  }

  return {
    async getPassport(normalized) {
      // Unbound names are answered without a cache entry: no scan, no clock.
      const active = await deps.paymentBindings.findActiveByNormalized(normalized);
      if (!active || !rules || !deps.paymentScanner) {
        const latest = await deps.paymentBindings.findLatestByNormalized(normalized);
        return { binding: null, latest, aggregate: null, stale: false, scannedAt: null };
      }
      // Ownership is read live, not inherited from the index. A package sale
      // retires the old payment binding immediately: the old owner must not
      // keep acting for a name that now belongs to someone else.
      const currentOwner = await deps.chain.getOwner(active.label).catch(() => null);
      if (!currentOwner || currentOwner.toLowerCase() !== active.ownerAddress.toLowerCase()) {
        if (currentOwner) {
          await deps.paymentBindings.markUnbound(active.normalized, null, new Date());
        }
        const latest = await deps.paymentBindings.findLatestByNormalized(normalized);
        cache.delete(normalized);
        return { binding: null, latest, aggregate: null, stale: false, scannedAt: null };
      }

      const cached = cache.get(normalized);
      if (cached && cached.expiresAt > Date.now()) return cached.snapshot;

      if (cached?.refresh) return cached.refresh;

      const refresh = (async () => {
        try {
          const snapshot = await buildSnapshot(normalized);
          cache.set(normalized, { snapshot, expiresAt: Date.now() + freshMs });
          return snapshot;
        } catch (error) {
          // Serve the last good value as stale rather than erroring; a fresh
          // passport with no history is the empty aggregate.
          const previous = cache.get(normalized)?.snapshot;
          if (previous) {
            cache.set(normalized, {
              snapshot: { ...previous, stale: true },
              expiresAt: Date.now() + freshMs,
            });
            return { ...previous, stale: true };
          }
          const latest = await deps.paymentBindings.findLatestByNormalized(normalized);
          cache.set(normalized, {
            snapshot: { binding: active, latest, aggregate: null, stale: true, scannedAt: null },
            expiresAt: Date.now() + freshMs,
          });
          return cache.get(normalized)!.snapshot;
        } finally {
          const entry = cache.get(normalized);
          if (entry) delete entry.refresh;
        }
      })();

      cache.set(normalized, {
        snapshot: cached?.snapshot ?? { binding: active, latest: active, aggregate: null, stale: false, scannedAt: null },
        expiresAt: 0,
        refresh,
      });
      return refresh;
    },

    async sweepAll() {
      if (!rules || !deps.paymentScanner) return;
      const bindings = await deps.paymentBindings.listActive();
      for (let index = 0; index < bindings.length; index += SWEEP_BATCH) {
        const batch = bindings.slice(index, index + SWEEP_BATCH);
        await Promise.all(
          batch.map((binding) =>
            this.getPassport(binding.normalized).catch(() => {
              // Best effort by contract: one bad binding cannot stop the sweep.
            }),
          ),
        );
      }
    },
  };
}
