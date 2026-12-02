import type { PaymentsRulesConfig } from './config.js';

/**
 * Payment stamps (roadmap phase 1, "付款即章").
 *
 * The name owner binds a payment address to their name (ENS text record
 * `tapeid.pay`, owner-signed, issuer-relayed). The indexer then scans
 * stablecoin Transfer logs SENT by that address and this module turns the raw
 * transfers into the published passport stats.
 *
 * Everything here is a pure function of (transfers, context, rules) so the
 * rules can change and history be recomputed offline, and so the aggregation
 * is unit-testable without a chain.
 */

/** ENS text record key holding the bound payment address (or '' to unbind). */
export const PAY_TEXT_KEY = 'tapeid.pay';

/** One raw stablecoin Transfer event, decoded by the scanner. */
export interface StampTransfer {
  chainId: number;
  txHash: string;
  logIndex: number;
  /** Sender (must equal the bound address; kept explicit for auditability). */
  from: string;
  /** Recipient — the counterparty this transfer counts towards. */
  to: string;
  /** Token contract (USDT / USDC). */
  token: string;
  valueBaseUnits: bigint;
  blockNumber: number;
  /** Block timestamp (seconds since epoch). Day bucketing uses UTC days. */
  timestamp: number;
}

/**
 * Everything the aggregation needs to know about the world besides the
 * transfers themselves. Supplied by the caller so this file stays pure.
 */
export interface CounterpartyContext {
  /** Lowercase addresses of every wallet that owns a TapeID name. */
  nameOwnerAddresses: Set<string>;
  /** Extra qualified payees (config/payments.json counterpartyWhitelist), lowercase. */
  whitelist: string[];
  /** Lowercase addresses controlled by the SAME owner as the bound name (self-pay exclusion). */
  payerOwnerAddresses: Set<string>;
}

/** Same shape as PaymentsRulesConfig but the pure core only needs these. */
export interface PassportRules {
  minTransferUsd: number;
  perCounterpartyPerDayCap: number;
  cumulativeBandsUsd: number[];
  maxProofs: number;
}

/** Per-token metadata needed to convert base units to USD. */
export interface TokenMetadata {
  decimals: number;
  /** Stablecoins are treated as $1 (usdPerToken: 1). */
  usdPerToken: number;
}

export interface PassportProof {
  chainId: number;
  txHash: string;
  logIndex: number;
  to: string;
  usd: number;
  timestamp: number;
  /** Prefixed by the caller (scanner knows the explorer base URL). */
  explorerUrl?: string;
}

export interface PassportStats {
  /** Counted transfers (after all exclusion rules). */
  count: number;
  /** Distinct counterparties among counted transfers. */
  counterparties: number;
  /** Sum of counted transfer amounts in USD. Rounding only at the edges. */
  totalUsd: number;
  /** Index into rules.cumulativeBandsUsd, or the length of that list at the top. */
  band: number;
  firstAt: number | null;
  lastAt: number | null;
  /** Chain ids that contributed counted transfers, ascending. */
  chains: number[];
}

export interface PassportAggregate {
  stats: PassportStats;
  /** Most recent counted transfers, newest first, at most rules.maxProofs. */
  proofs: PassportProof[];
}

function dayBucket(timestamp: number): number {
  return Math.floor(timestamp / 86_400);
}

/**
 * Convert base units to USD cents (integer math internally to avoid float
 * drift across re-aggregations). Returns null if the token is unknown.
 */
export function usdCents(
  transfer: Pick<StampTransfer, 'token' | 'valueBaseUnits'>,
  tokens: Record<string, TokenMetadata>,
): number | null {
  const meta = tokens[transfer.token.toLowerCase()];
  if (!meta) return null;
  const baseUnitsPerUsd = 10n ** BigInt(meta.decimals);
  const valueUsdCents =
    (transfer.valueBaseUnits * 100n * BigInt(Math.round(meta.usdPerToken * 1000))) /
    (baseUnitsPerUsd * 1000n);
  return Number(valueUsdCents);
}

/**
 * Apply the published rules, in the published order:
 *   1. self-pay exclusion (recipient belongs to the same owner)
 *   2. counterparty qualification (recipient holds a TapeID name, or is whitelisted)
 *   3. minimum amount
 *   4. per-counterparty per-UTC-day cap (oldest transfers of that day count first)
 */
export function countedTransfers(
  transfers: StampTransfer[],
  ctx: CounterpartyContext,
  rules: PassportRules,
  tokens: Record<string, TokenMetadata>,
): Array<{ transfer: StampTransfer; usdCents: number }> {
  const whitelist = new Set(ctx.whitelist.map((address) => address.toLowerCase()));
  const counted: Array<{ transfer: StampTransfer; usdCents: number }> = [];

  // Sort by (timestamp, chainId, logIndex) so the day cap keeps the earliest
  // transfers of a bucket — deterministic regardless of scan order.
  const ordered = [...transfers].sort(
    (a, b) => a.timestamp - b.timestamp || a.chainId - b.chainId || a.logIndex - b.logIndex,
  );

  const perDay = new Map<string, number>();
  for (const transfer of ordered) {
    const to = transfer.to.toLowerCase();
    // 1. Self-pay: paying another address of the same owner never counts.
    if (ctx.payerOwnerAddresses.has(to)) continue;
    // 2. Counterparty qualification.
    if (!ctx.nameOwnerAddresses.has(to) && !whitelist.has(to)) continue;
    // 3. Minimum amount.
    const cents = usdCents(transfer, tokens);
    if (cents === null) continue;
    if (cents < Math.round(rules.minTransferUsd * 100)) continue;
    // 4. Per-counterparty per-day cap.
    const key = `${to}:${dayBucket(transfer.timestamp)}`;
    const used = perDay.get(key) ?? 0;
    if (used >= rules.perCounterpartyPerDayCap) continue;
    perDay.set(key, used + 1);
    counted.push({ transfer, usdCents: cents });
  }

  return counted;
}

/**
 * Aggregate counted transfers into the published stats. Amounts are summed in
 * integer cents; only the final totalUsd is converted to dollars.
 */
export function aggregatePassport(
  transfers: StampTransfer[],
  ctx: CounterpartyContext,
  rules: PassportRules,
  tokens: Record<string, TokenMetadata>,
): PassportAggregate {
  const counted = countedTransfers(transfers, ctx, rules, tokens);

  const counterparties = new Set<string>();
  const chains = new Set<number>();
  let totalCents = 0;
  for (const { transfer, usdCents: cents } of counted) {
    counterparties.add(transfer.to.toLowerCase());
    chains.add(transfer.chainId);
    totalCents += cents;
  }

  let band = 0;
  const totalUsd = totalCents / 100;
  while (band < rules.cumulativeBandsUsd.length && totalUsd >= rules.cumulativeBandsUsd[band]) {
    band += 1;
  }

  // Proofs: newest first.
  const newest = [...counted]
    .sort(
      (a, b) =>
        b.transfer.timestamp - a.transfer.timestamp ||
        b.transfer.chainId - a.transfer.chainId ||
        b.transfer.logIndex - a.transfer.logIndex,
    )
    .slice(0, rules.maxProofs);

  return {
    stats: {
      count: counted.length,
      counterparties: counterparties.size,
      totalUsd,
      band,
      firstAt: counted.length > 0 ? counted[0].transfer.timestamp : null,
      lastAt: counted.length > 0 ? counted[counted.length - 1].transfer.timestamp : null,
      chains: [...chains].sort((a, b) => a - b),
    },
    proofs: newest.map(({ transfer, usdCents: cents }) => ({
      chainId: transfer.chainId,
      txHash: transfer.txHash,
      logIndex: transfer.logIndex,
      to: transfer.to.toLowerCase(),
      usd: cents / 100,
      timestamp: transfer.timestamp,
    })),
  };
}

/** Convenience: derive the pure PassportRules from the config file shape. */
export function passportRulesFromConfig(config: PaymentsRulesConfig): PassportRules {
  return {
    minTransferUsd: config.minTransferUsd,
    perCounterpartyPerDayCap: config.perCounterpartyPerDayCap,
    cumulativeBandsUsd: config.cumulativeBandsUsd,
    maxProofs: config.maxProofs,
  };
}
