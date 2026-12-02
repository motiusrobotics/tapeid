import type { Address } from 'viem';
import type {
  CardVersion,
  CardsRepo,
  CertificationIntent,
  CertificationIntentsRepo,
  CertificateBonus,
  CertificateBonusRepo,
  InvitationClaim,
  InvitationClaimsRepo,
  NamesRepo,
  NewRegistry,
  PackageQuote,
  PackageQuotesRepo,
  PaymentBinding,
  PaymentBindingsRepo,
  PaymentScan,
  PaymentScansRepo,
  PaymentTransfersRepo,
  PurchaseQuote,
  PurchaseRepo,
  RegistrationRequest,
  RegistrationRequestRepo,
  RegistrationRequestStatus,
  Registry,
  SponsorshipEntry,
  SponsorshipRepo,
  StoredPaymentTransfer,
  XActivation,
  XActivationsRepo,
} from '../deps.js';

/**
 * In-memory index for tests and for local runs without Postgres.
 *
 * The chain remains the source of truth: this only caches what the API already
 * learned from the chain, so losing it costs nothing but a re-read.
 */
export function createMemoryRepos(): {
  names: NamesRepo;
  sponsorship: SponsorshipRepo;
  requests: RegistrationRequestRepo;
  cards: CardsRepo;
  invitationClaims: InvitationClaimsRepo;
  xActivations: XActivationsRepo;
  certificateBonuses: CertificateBonusRepo;
  purchases: PurchaseRepo;
  packageQuotes: PackageQuotesRepo;
  certificationIntents: CertificationIntentsRepo;
  paymentBindings: PaymentBindingsRepo;
  paymentScans: PaymentScansRepo;
  paymentTransfers: PaymentTransfersRepo;
} {
  const byNormalized = new Map<string, Registry>();
  const sponsorships: Array<SponsorshipEntry & { sponsoredAt: Date }> = [];
  const registrationRequests = new Map<string, RegistrationRequest>();
  const cardVersions: CardVersion[] = [];
  const invitationClaims = new Map<string, InvitationClaim>();
  const xActivations: XActivation[] = [];
  const purchaseQuotes = new Map<string, PurchaseQuote>();
  const packageQuotes = new Map<string, PackageQuote>();
  const certificationIntents = new Map<string, CertificationIntent>();
  const paymentBindings: PaymentBinding[] = [];
  const paymentScans = new Map<string, PaymentScan>();
  const paymentTransfers = new Map<number, StoredPaymentTransfer[]>();
  let nextId = 1;

  const names: NamesRepo = {
    async findByNormalized(normalized) {
      return byNormalized.get(normalized) ?? null;
    },
    async listByOwner(owner: Address) {
      const target = owner.toLowerCase();
      return [...byNormalized.values()].filter(
        (record) => record.ownerAddress.toLowerCase() === target,
      );
    },
    async insert(record: NewRegistry) {
      const stored: Registry = {
        ...record,
        id: nextId++,
        registeredAt: record.registeredAt ?? new Date(),
      };
      byNormalized.set(stored.normalized, stored);
      return stored;
    },
    async listAll() {
      return [...byNormalized.values()];
    },
    async updateOwner(normalized, ownerAddress) {
      const existing = byNormalized.get(normalized);
      if (!existing) return null;
      const updated: Registry = { ...existing, ownerAddress, status: 'active' };
      byNormalized.set(normalized, updated);
      return updated;
    },
  };

  const sponsorship: SponsorshipRepo = {
    async countForWalletSince(wallet, since) {
      const target = wallet.toLowerCase();
      return sponsorships.filter(
        (entry) =>
          !entry.paid &&
          entry.wallet.toLowerCase() === target &&
          entry.sponsoredAt >= since,
      ).length;
    },
    async countForWalletLifetime(wallet) {
      const target = wallet.toLowerCase();
      return sponsorships.filter(
        (entry) => !entry.paid && entry.wallet.toLowerCase() === target,
      ).length;
    },
    async countPlatformSince(since) {
      return sponsorships.filter((entry) => !entry.paid && entry.sponsoredAt >= since).length;
    },
    async countPlatformLifetime() {
      return sponsorships.filter((entry) => !entry.paid).length;
    },
    async record(entry) {
      sponsorships.push({ ...entry, sponsoredAt: entry.sponsoredAt ?? new Date() });
    },
  };

  const requests: RegistrationRequestRepo = {
    async insert(record) {
      const stored: RegistrationRequest = { ...record, createdAt: record.createdAt ?? new Date() };
      registrationRequests.set(stored.id, stored);
      return stored;
    },
    async findById(id) {
      return registrationRequests.get(id) ?? null;
    },
    async countOpenByHost(host) {
      return [...registrationRequests.values()].filter(
        (request) => request.status === 'pending' && request.requestedByHost === host,
      ).length;
    },
    async countOpenBySubject(subject) {
      const target = subject.toLowerCase();
      return [...registrationRequests.values()].filter(
        (request) => request.status === 'pending' && request.requestedFor.toLowerCase() === target,
      ).length;
    },
    async markStatus(id, status: RegistrationRequestStatus, at) {
      const existing = registrationRequests.get(id);
      if (!existing) return;
      registrationRequests.set(id, {
        ...existing,
        status,
        confirmedAt: status === 'confirmed' ? at : existing.confirmedAt,
      });
    },
  };

  const cards: CardsRepo = {
    async addVersion(input) {
      const existing = cardVersions.filter((row) => row.nameId === input.nameId);
      const version = existing.length === 0 ? 1 : Math.max(...existing.map((row) => row.version)) + 1;
      const stored: CardVersion = {
        id: cardVersions.length + 1,
        nameId: input.nameId,
        version,
        contentHash: input.contentHash,
        visibility: input.visibility,
        ipfsCid: input.ipfsCid ?? null,
        createdAt: input.createdAt ?? new Date(),
      };
      cardVersions.push(stored);
      return stored;
    },
    async listVersions(nameId) {
      return cardVersions
        .filter((row) => row.nameId === nameId)
        .sort((a, b) => b.version - a.version);
    },
  };

  const bonusRows = new Map<string, CertificateBonus>();
  const certificateBonuses: CertificateBonusRepo = {
    async findByCircuit(processor, circuitId) {
      return bonusRows.get(`${processor.toLowerCase()}:${circuitId}`) ?? null;
    },
    async markClaimed(bonus) {
      const key = `${bonus.processor.toLowerCase()}:${bonus.circuitId}`;
      if (!bonusRows.has(key)) bonusRows.set(key, bonus);
    },
    async count() {
      return bonusRows.size;
    },
  };

  const claims: InvitationClaimsRepo = {
    async findByWallet(wallet) {
      return invitationClaims.get(wallet.toLowerCase()) ?? null;
    },
    async markClaimed(claim) {
      invitationClaims.set(claim.wallet.toLowerCase(), claim);
    },
    async listClaimedWallets() {
      return [...invitationClaims.keys()];
    },
  };

  const socialActivations: XActivationsRepo = {
    async reserve(input) {
      const cutoff = Date.now() - 30 * 60 * 1000;
      for (let index = xActivations.length - 1; index >= 0; index -= 1) {
        const row = xActivations[index];
        if (row.status === 'reserved' && row.createdAt.getTime() < cutoff) {
          xActivations.splice(index, 1);
        }
      }
      const retry = xActivations.find(
        (row) =>
          row.status === 'reserved' &&
          row.xHandle === input.xHandle &&
          row.postId === input.postId &&
          row.wallet.toLowerCase() === input.wallet.toLowerCase() &&
          row.label === input.label,
      );
      if (retry) return retry;
      if (
        xActivations.some(
          (row) =>
            row.xHandle === input.xHandle ||
            row.postId === input.postId ||
            row.wallet.toLowerCase() === input.wallet.toLowerCase(),
        )
      ) {
        return null;
      }
      const row: XActivation = {
        ...input,
        txHash: null,
        status: 'reserved',
        createdAt: new Date(),
        completedAt: null,
      };
      xActivations.push(row);
      return row;
    },
    async findByPost(input) {
      return (
        xActivations.find(
          (entry) =>
            entry.postId === input.postId &&
            entry.wallet.toLowerCase() === input.wallet.toLowerCase(),
        ) ?? null
      );
    },
    async complete(input) {
      const row = xActivations.find(
        (entry) =>
          entry.xHandle === input.xHandle &&
          entry.postId === input.postId &&
          entry.wallet.toLowerCase() === input.wallet.toLowerCase(),
      );
      if (!row) return;
      row.txHash = input.txHash;
      row.status = 'complete';
      row.completedAt = input.at;
    },
    async release(input) {
      const index = xActivations.findIndex(
        (entry) =>
          entry.xHandle === input.xHandle &&
          entry.postId === input.postId &&
          entry.wallet.toLowerCase() === input.wallet.toLowerCase() &&
          entry.status === 'reserved',
      );
      if (index >= 0) xActivations.splice(index, 1);
    },
    async findByLabel(label) {
      return [...xActivations].reverse().find((entry) => entry.label === label) ?? null;
    },
    async countComplete() {
      return xActivations.filter((row) => row.status === 'complete').length;
    },
    async countCompleteSince(since) {
      return xActivations.filter(
        (row) => row.status === 'complete' && row.completedAt !== null && row.completedAt >= since,
      ).length;
    },
  };

  // D19: purchase quotes. The paid-tx set is shared state checked inside
  // settleQuote so a payment hash can never settle two quotes in one process.
  const usedPaymentTxHashes = new Set<string>();
  const purchases: PurchaseRepo = {
    async insertQuote(input) {
      const stored: PurchaseQuote = {
        ...input,
        status: 'open',
        paymentTxHash: null,
        registerTxHash: null,
        createdAt: input.createdAt ?? new Date(),
      };
      purchaseQuotes.set(stored.id, stored);
      return stored;
    },
    async findQuote(id) {
      return purchaseQuotes.get(id) ?? null;
    },
    async countOpenByOwner(owner) {
      const target = owner.toLowerCase();
      return [...purchaseQuotes.values()].filter(
        (quote) => quote.status === 'open' && quote.owner.toLowerCase() === target,
      ).length;
    },
    async settleQuote(id, paymentTxHash, at) {
      const quote = purchaseQuotes.get(id);
      if (!quote) return null;
      const tx = paymentTxHash.toLowerCase();
      if (quote.status !== 'open' || quote.expiresAt <= at) {
        return null;
      }
      // A payment hash already seen is double-spending — unless it is this
      // same quote retrying after a reopened register step, which is the
      // documented recovery path: the hash stays bound to this quote alone.
      if (usedPaymentTxHashes.has(tx) && quote.paymentTxHash !== tx) {
        return null;
      }
      const updated: PurchaseQuote = { ...quote, status: 'settling', paymentTxHash };
      purchaseQuotes.set(id, updated);
      usedPaymentTxHashes.add(tx);
      return updated;
    },
    async reopenQuote(id) {
      const quote = purchaseQuotes.get(id);
      if (!quote || quote.status !== 'settling') return;
      // Payment stays bound; only the register step is retried.
      purchaseQuotes.set(id, { ...quote, status: 'open' });
    },
    async markSettled(id, registerTxHash, at) {
      const quote = purchaseQuotes.get(id);
      if (!quote) return;
      purchaseQuotes.set(id, { ...quote, status: 'settled', registerTxHash, expiresAt: at });
    },
    async markStatus(id, status) {
      const quote = purchaseQuotes.get(id);
      if (!quote) return;
      purchaseQuotes.set(id, { ...quote, status });
    },
    async countSettledForOwnerSince(owner, since) {
      const target = owner.toLowerCase();
      return [...purchaseQuotes.values()].filter(
        (quote) =>
          quote.owner.toLowerCase() === target &&
          (quote.status === 'settled' || quote.status === 'settling') &&
          quote.createdAt >= since,
      ).length;
    },
    async purchaseTotals() {
      const settled = [...purchaseQuotes.values()].filter((quote) => quote.status === 'settled');
      const totalUsd = settled.reduce((sum, quote) => sum + quote.priceUsd, 0);
      const lastSettledAt = settled.reduce<Date | null>(
        (latest, quote) => (latest === null || quote.expiresAt > latest ? quote.expiresAt : latest),
        null,
      );
      return { count: settled.length, totalUsd: Math.round(totalUsd * 100) / 100, lastSettledAt };
    },
  };

  const certification: CertificationIntentsRepo = {
    async insert({ contact, note, createdAt }) {
      const key = contact.trim().toLowerCase();
      const existing = certificationIntents.get(key);
      // A repeat sign-up is not a new signal; it keeps its original date.
      if (existing) return existing;
      const record: CertificationIntent = {
        id: `cert-${nextId++}`,
        contact: contact.trim(),
        note: note?.trim() || null,
        createdAt: createdAt ?? new Date(),
      };
      certificationIntents.set(key, record);
      return record;
    },
    async countAll() {
      return certificationIntents.size;
    },
    async countSince(since) {
      return [...certificationIntents.values()].filter((entry) => entry.createdAt >= since).length;
    },
  };

  const packageQuoteRepo: PackageQuotesRepo = {
    async insertQuote(input) {
      const now = input.createdAt ?? new Date();
      for (const quote of packageQuotes.values()) {
        if (
          quote.status === 'open' &&
          quote.expiresAt <= now
        ) {
          packageQuotes.set(quote.id, { ...quote, status: 'expired' });
        }
        if (
          quote.status === 'open' &&
          quote.expiresAt > now &&
          quote.label.toLowerCase() === input.label.toLowerCase()
        ) {
          return null;
        }
      }
      const stored: PackageQuote = {
        ...input,
        status: 'open',
        txHash: null,
        node: null,
        circuitIds: [],
        createdAt: now,
      };
      packageQuotes.set(stored.id, stored);
      return stored;
    },
    async findQuote(id) {
      return packageQuotes.get(id) ?? null;
    },
    async findActiveByLabel(label, at) {
      return (
        [...packageQuotes.values()].find(
          (quote) =>
            quote.status === 'open' &&
            quote.expiresAt > at &&
            quote.label.toLowerCase() === label.toLowerCase(),
        ) ?? null
      );
    },
    async cancelQuote(id, owner, at) {
      const quote = packageQuotes.get(id);
      if (
        !quote ||
        quote.status !== 'open' ||
        quote.expiresAt <= at ||
        quote.owner.toLowerCase() !== owner.toLowerCase()
      ) {
        return null;
      }
      const cancelled: PackageQuote = { ...quote, status: 'cancelled' };
      packageQuotes.set(id, cancelled);
      return cancelled;
    },
    async markSettled(id, receipt) {
      const quote = packageQuotes.get(id);
      if (quote) {
        packageQuotes.set(id, {
          ...quote,
          status: 'settled',
          txHash: receipt.txHash,
          node: receipt.node,
          circuitIds: receipt.circuitIds,
        });
      }
    },
    async expireStale(at) {
      let count = 0;
      for (const quote of packageQuotes.values()) {
        if (quote.status === 'open' && quote.expiresAt <= at) {
          packageQuotes.set(quote.id, { ...quote, status: 'expired' });
          count += 1;
        }
      }
      return count;
    },
  };

  const paymentBindingsRepo: PaymentBindingsRepo = {
    async upsert(input) {
      const now = input.boundAt ?? new Date();
      // Retire any active binding for this name first.
      for (const [index, binding] of paymentBindings.entries()) {
        if (binding.normalized === input.normalized && binding.active) {
          paymentBindings[index] = { ...binding, active: false, unboundAt: now };
        }
      }
      const stored: PaymentBinding = {
        id: nextId++,
        normalized: input.normalized,
        label: input.label,
        paymentAddress: input.paymentAddress.toLowerCase() as Address,
        ownerAddress: input.ownerAddress.toLowerCase() as Address,
        txHash: input.txHash,
        boundAt: now,
        unboundAt: null,
        active: true,
      };
      paymentBindings.push(stored);
      return stored;
    },
    async findActiveByNormalized(normalized) {
      return (
        paymentBindings.find((b) => b.normalized === normalized && b.active) ?? null
      );
    },
    async findLatestByNormalized(normalized) {
      const rows = paymentBindings.filter((b) => b.normalized === normalized);
      return rows.length > 0 ? rows[rows.length - 1] : null;
    },
    async listActive() {
      return paymentBindings.filter((b) => b.active);
    },
    async markUnbound(normalized, txHash, at) {
      for (const [index, binding] of paymentBindings.entries()) {
        if (binding.normalized === normalized && binding.active) {
          paymentBindings[index] = {
            ...binding,
            active: false,
            unboundAt: at,
            txHash: txHash ?? binding.txHash,
          };
        }
      }
    },
  };

  const paymentScansRepo: PaymentScansRepo = {
    async ensure(bindingId, chainId, fromBlock) {
      const key = `${bindingId}:${chainId}`;
      const existing = paymentScans.get(key);
      if (existing) return existing;
      const scan: PaymentScan = {
        bindingId,
        chainId,
        fromBlock,
        lastScannedBlock: fromBlock,
        scanStatus: 'pending',
        lastError: null,
        scannedAt: null,
      };
      paymentScans.set(key, scan);
      return scan;
    },
    async get(bindingId, chainId) {
      return paymentScans.get(`${bindingId}:${chainId}`) ?? null;
    },
    async saveCursor(bindingId, chainId, lastScannedBlock, status, error = null) {
      const key = `${bindingId}:${chainId}`;
      const existing = paymentScans.get(key);
      if (!existing) return;
      paymentScans.set(key, {
        ...existing,
        lastScannedBlock,
        scanStatus: status,
        lastError: error,
        scannedAt: new Date(),
      });
    },
  };

  const paymentTransfersRepo: PaymentTransfersRepo = {
    async insertMany(bindingId, transfers) {
      const rows = paymentTransfers.get(bindingId) ?? [];
      const seen = new Set(rows.map((row) => `${row.chainId}:${row.txHash}:${row.logIndex}`));
      let added = 0;
      for (const transfer of transfers) {
        const key = `${transfer.chainId}:${transfer.txHash}:${transfer.logIndex}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push(transfer);
        added += 1;
      }
      paymentTransfers.set(bindingId, rows);
      return added;
    },
    async listByBinding(bindingId) {
      return [...(paymentTransfers.get(bindingId) ?? [])].sort((a, b) => a.blockNumber - b.blockNumber);
    },
    async deleteByBinding(bindingId) {
      paymentTransfers.delete(bindingId);
    },
  };

  return { names, sponsorship, requests, cards, certificateBonuses, invitationClaims: claims, xActivations: socialActivations, purchases, packageQuotes: packageQuoteRepo, certificationIntents: certification, paymentBindings: paymentBindingsRepo, paymentScans: paymentScansRepo, paymentTransfers: paymentTransfersRepo };
}
