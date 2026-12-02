import type { TapeidConfig, ReservedIndex } from '@tapeid/core';
import type { Address, Hex } from 'viem';
import type { Logger } from './observability.js';

export type Registry = {
  id: number;
  label: string;
  fullName: string;
  normalized: string;
  ownerAddress: Address;
  tier: 'free' | 'premium' | 'enterprise';
  status: 'active' | 'expired' | 'reserved';
  registeredAt: Date;
  registeredVia: 'web' | 'mcp';
  agentHost: string | null;
  txHash: Hex | null;
};

export type NewRegistry = Omit<Registry, 'id' | 'registeredAt'> & { registeredAt?: Date };

export interface NamesRepo {
  findByNormalized(normalized: string): Promise<Registry | null>;
  listByOwner(owner: Address): Promise<Registry[]>;
  insert(record: NewRegistry): Promise<Registry>;
  /** Every indexed row. Used by the reconciliation job. */
  listAll(): Promise<Registry[]>;
  /** Used by reconciliation: the chain says the owner changed. */
  updateOwner(normalized: string, ownerAddress: Address): Promise<Registry | null>;
}

export interface SponsorshipEntry {
  wallet: Address;
  txHash: Hex;
  nameId?: number | null;
  gasCostWei?: bigint;
  sponsoredAt?: Date;
  /** D19: true when the wallet paid for this name. Paid rows are excluded from every free-claim cap. */
  paid?: boolean;
}

export interface SponsorshipRepo {
  countForWalletSince(wallet: Address, since: Date): Promise<number>;
  countForWalletLifetime(wallet: Address): Promise<number>;
  countPlatformSince(since: Date): Promise<number>;
  /** Every sponsored registration ever, for the total count and USD caps. */
  countPlatformLifetime(): Promise<number>;
  record(entry: SponsorshipEntry): Promise<void>;
}

export type PurchaseQuoteStatus = 'open' | 'settling' | 'settled' | 'expired' | 'failed';
export type PurchaseKind = 'tier-4' | 'additional-name';

/**
 * D19: a price locked for one label and one payer. The buyer transfers the
 * quoted USDT amount on-chain, then submits with the payment tx hash; the API
 * verifies the Transfer and only then sponsors the registration.
 *
 * `paymentTxHash` is unique across the table: one payment buys exactly one
 * name, enforced by the database, not by application discipline.
 */
export interface PurchaseQuote {
  id: string;
  label: string;
  owner: Address;
  kind: PurchaseKind;
  priceUsd: number;
  /** Integer amount in token base units, decimal string (e.g. "5000000"). */
  amountBaseUnits: string;
  token: Address;
  treasury: Address;
  chainId: number;
  status: PurchaseQuoteStatus;
  paymentTxHash: Hex | null;
  registerTxHash: Hex | null;
  expiresAt: Date;
  createdAt: Date;
}

export interface PurchaseRepo {
  insertQuote(
    quote: Omit<PurchaseQuote, 'status' | 'paymentTxHash' | 'registerTxHash' | 'createdAt'> & {
      createdAt?: Date;
    },
  ): Promise<PurchaseQuote>;
  findQuote(id: string): Promise<PurchaseQuote | null>;
  countOpenByOwner(owner: Address): Promise<number>;
  /**
   * Atomically binds a payment tx to an open, unexpired quote.
   * Null when the quote is gone, not open, expired, or the tx is already used.
   */
  settleQuote(id: string, paymentTxHash: Hex, at: Date): Promise<PurchaseQuote | null>;
  /** Register failed: the payment stays bound and the same tx can be retried. */
  reopenQuote(id: string): Promise<void>;
  markSettled(id: string, registerTxHash: Hex, at: Date): Promise<void>;
  markStatus(id: string, status: 'expired' | 'failed', at: Date): Promise<void>;
  /** Settled purchases for a wallet since a date (daily purchase cap). */
  countSettledForOwnerSince(owner: Address, since: Date): Promise<number>;
  /** Aggregate over settled purchases, for the public scoreboard. */
  purchaseTotals(): Promise<{ count: number; totalUsd: number; lastSettledAt: Date | null }>;
}

export type PackageQuoteStatus = 'open' | 'settled' | 'cancelled' | 'expired';

export interface PackageQuoteCircuit {
  role: string;
  template: string;
  priceUsd: number;
}

/**
 * A short reservation for a complete identity package. The normalized label is
 * unique while the quote is open, so two API instances cannot reserve it for
 * two different wallets.
 */
export interface PackageQuote {
  id: string;
  label: string;
  owner: Address;
  circuits: PackageQuoteCircuit[];
  namePriceUsd: number;
  circuitsPriceUsd: number;
  totalUsd: number;
  currency: string;
  chainId: number;
  status: PackageQuoteStatus;
  txHash: Hex | null;
  node: Hex | null;
  circuitIds: string[];
  expiresAt: Date;
  createdAt: Date;
}

export interface PackageQuotesRepo {
  /** Null when another live quote already holds the same normalized label. */
  insertQuote(
    quote: Omit<PackageQuote, 'status' | 'createdAt'> & { createdAt?: Date },
  ): Promise<PackageQuote | null>;
  findQuote(id: string): Promise<PackageQuote | null>;
  findActiveByLabel(label: string, at: Date): Promise<PackageQuote | null>;
  cancelQuote(id: string, owner: Address, at: Date): Promise<PackageQuote | null>;
  markSettled(
    id: string,
    receipt: { txHash: Hex; node: Hex; circuitIds: string[] },
    at: Date,
  ): Promise<void>;
  expireStale(at: Date): Promise<number>;
}

/**
 * D17: the proof that an invitation was spent. One invitation is worth one
 * name, so this ledger — not the config file — is what stops a second claim.
 *
 * The config file lists who was invited; this table records who already used
 * it. Keeping them apart means `pnpm push:config` cannot reset a claim, and a
 * claim survives the invitation row being edited out of the list.
 */
export interface InvitationClaim {
  wallet: Address;
  claimedLabel: string;
  txHash: Hex | null;
  claimedAt: Date;
}

/** A free short name given for a taped-out rule certificate. */
export interface CertificateBonus {
  processor: string;
  circuitId: string;
  wallet: Address;
  claimedLabel: string;
  txHash: Hex | null;
  claimedAt: Date;
}

export interface CertificateBonusRepo {
  findByCircuit(processor: string, circuitId: string): Promise<CertificateBonus | null>;
  /** Idempotent per circuit: a second write for the same circuit is a no-op. */
  markClaimed(bonus: CertificateBonus): Promise<void>;
  count(): Promise<number>;
}

export interface InvitationClaimsRepo {
  findByWallet(wallet: Address): Promise<InvitationClaim | null>;
  /** Idempotent per wallet: writing a second claim for the same wallet is a no-op. */
  markClaimed(claim: InvitationClaim): Promise<void>;
  /** Every wallet that has spent its invitation, lowercased. For the public count. */
  listClaimedWallets(): Promise<string[]>;
}

export interface XActivation {
  xHandle: string;
  postId: string;
  postUrl: string;
  wallet: Address;
  label: string;
  txHash: Hex | null;
  status: 'reserved' | 'complete';
  createdAt: Date;
  completedAt: Date | null;
}

/**
 * One verified X activation per X account, post and wallet. The unique keys
 * live in the database, not in an application pre-check, so two concurrent
 * claims cannot both spend the same social proof.
 */
export interface XActivationsRepo {
  reserve(input: Omit<XActivation, 'txHash' | 'status' | 'createdAt' | 'completedAt'>): Promise<XActivation | null>;
  findByPost(input: { postId: string; wallet: Address }): Promise<XActivation | null>;
  complete(input: { xHandle: string; postId: string; wallet: Address; txHash: Hex; at: Date }): Promise<void>;
  release(input: { xHandle: string; postId: string; wallet: Address }): Promise<void>;
  findByLabel(label: string): Promise<XActivation | null>;
  countComplete(): Promise<number>;
  countCompleteSince(since: Date): Promise<number>;
}

/**
 * Card version history.
 *
 * The chain keeps every version too — Durin's resolver writes text records into
 * versioned storage — but this index is what lets us show the history without
 * walking chain state. It only knows what was published through this API; a
 * record written directly to the registry will not appear here.
 */
export interface CardVersion {
  id: number;
  nameId: number;
  version: number;
  contentHash: string;
  visibility: Record<string, string>;
  ipfsCid: string | null;
  createdAt: Date;
}

export interface CardsRepo {
  addVersion(input: {
    nameId: number;
    contentHash: string;
    visibility: Record<string, string>;
    ipfsCid?: string | null;
    createdAt?: Date;
  }): Promise<CardVersion>;
  listVersions(nameId: number): Promise<CardVersion[]>;
}

export interface ChainReader {
  /**
   * Every name this registrar has minted, read from its own events.
   *
   * The index is a cache and can be empty (a memory index is emptied by a
   * restart), so anything published as a fact about the world has to come from
   * here. Implementations may cache: this walks logs, it is not a per-request
   * read.
   */
  listNames(): Promise<Array<{ label: string; owner: Address; blockNumber: number; txHash: Hex }>>;
  /** Registrar's own view: min length, on-chain reserved mirror and ownership. */
  isLabelAvailable(label: string): Promise<boolean>;
  getOwner(label: string): Promise<Address | null>;
  /** Reads an ENS text record off the L2 registry. */
  readText(label: string, key: string): Promise<string | null>;
  /** Writes one, authorised by the owner's signature rather than by us. */
  writeText(input: {
    label: string;
    key: string;
    value: string;
    expiration: bigint;
    signer: Address;
    signature: Hex;
  }): Promise<{ txHash: Hex }>;
  register(input: {
    label: string;
    owner: Address;
    deadline: bigint;
    signature: Hex;
  }): Promise<{ txHash: Hex; node: Hex }>;
  /** Verify a registration transaction sent directly by the owner's wallet. */
  verifyRegistration?(input: {
    txHash: Hex;
    label: string;
    owner: Address;
  }): Promise<
    | { ok: true; node: Hex; blockNumber: number }
    | { ok: false; reason: 'NOT_FOUND' | 'REVERTED' | 'WRONG_OWNER' | 'NO_EVENT' }
  >;
  /**
   * D19: verifies an ERC-20 payment. Checks the receipt exists and succeeded,
   * then scans Transfer logs for `token` moving `from` → `to` with at least
   * `minAmount` base units. Read-only, so it works on a read-only node.
   */
  verifyPayment(input: {
    txHash: Hex;
    token: Address;
    from: Address;
    to: Address;
    minAmount: bigint;
  }): Promise<
    | { ok: true; amount: bigint; blockNumber: number }
    | { ok: false; reason: 'NOT_FOUND' | 'REVERTED' | 'WRONG_TOKEN' | 'WRONG_FROM' | 'WRONG_TO' | 'INSUFFICIENT' }
  >;
  /** Decode the atomic package checkout event and verify the buyer. */
  verifyPackagePurchase?(input: {
    txHash: Hex;
    buyer: Address;
  }): Promise<
    | { ok: true; node: Hex; label: string; circuitIds: string[]; blockNumber: number }
    | { ok: false; reason: 'NOT_FOUND' | 'REVERTED' | 'WRONG_BUYER' | 'NO_EVENT' }
  >;
  /** Active whole-package listings from the configured market contract. */
  listPackageListings?(limit?: number): Promise<Array<{
    id: string;
    seller: Address;
    nameRegistry: Address;
    nameTokenId: string;
    paymentToken: Address;
    priceBaseUnits: string;
    expiresAt: number;
    circuits: Array<{ processor: Address; circuitId: string }>;
  }>>;
  /**
   * Live ETH balance of the sponsor (issuer) wallet on the L2, published in
   * the metrics budget block so a stranger can see the giveaway is funded.
   * Optional: null when no issuer key is configured; implementations may
   * cache, and an RPC failure surfaces as null rather than an error.
   */
  getSponsorBalanceEth?(): Promise<number | null>;
}

export type RegistrationRequestStatus = 'pending' | 'confirmed' | 'expired' | 'rejected';

/**
 * A registration an AI asked for on its owner's behalf. It is only a request:
 * nothing is minted until the owner signs, and the token is stored hashed so a
 * database leak does not hand out confirm links.
 */
export interface RegistrationRequest {
  id: string;
  label: string;
  requestedByHost: string | null;
  /** Email address or wallet address the link is meant for. */
  requestedFor: string;
  confirmTokenHash: string;
  expiresAt: Date;
  status: RegistrationRequestStatus;
  createdAt: Date;
  confirmedAt: Date | null;
}

export interface RegistrationRequestRepo {
  insert(record: Omit<RegistrationRequest, 'createdAt'> & { createdAt?: Date }): Promise<RegistrationRequest>;
  findById(id: string): Promise<RegistrationRequest | null>;
  countOpenByHost(host: string): Promise<number>;
  countOpenBySubject(subject: string): Promise<number>;
  markStatus(id: string, status: RegistrationRequestStatus, at: Date): Promise<void>;
}

/**
 * Certification is designed ($5/month, phase 5) but not running, so there is
 * nothing to buy yet. This table collects who wants to be told when it opens.
 * Contacts stay private — only counts are published, same rule as invitations.
 */
export interface CertificationIntent {
  id: string;
  contact: string;
  note: string | null;
  createdAt: Date;
}

export interface CertificationIntentsRepo {
  /** Idempotent per contact (case-insensitive): a repeat sign-up is a no-op. */
  insert(input: { contact: string; note?: string | null; createdAt?: Date }): Promise<CertificationIntent>;
  countAll(): Promise<number>;
  countSince(since: Date): Promise<number>;
}

/**
 * Payment stamps (roadmap phase 1). A binding is the link between a name and
 * the wallet address its AI pays from, recorded when the owner signs the
 * `tapeid.pay` text record. Only the active binding is scanned; a rebind
 * retires the old row and the new row's from_block starts at the current head.
 */
export interface PaymentBinding {
  id: number;
  normalized: string;
  label: string;
  /** Lowercase. */
  paymentAddress: Address;
  /** Lowercase owner at bind time (self-pay exclusion uses the live owner set). */
  ownerAddress: Address;
  txHash: Hex | null;
  boundAt: Date;
  unboundAt: Date | null;
  active: boolean;
}

export interface PaymentBindingsRepo {
  /**
   * Creates a new active binding and deactivates any previous one for the
   * name. `unbind: true` (address '') only deactivates — it creates no row.
   */
  upsert(input: {
    normalized: string;
    label: string;
    paymentAddress: Address;
    ownerAddress: Address;
    txHash: Hex | null;
    boundAt?: Date;
  }): Promise<PaymentBinding>;
  findActiveByNormalized(normalized: string): Promise<PaymentBinding | null>;
  /** Most recent binding (active or not), so the passport can say "was bound". */
  findLatestByNormalized(normalized: string): Promise<PaymentBinding | null>;
  /** Every active binding, for the boot-time sweep. */
  listActive(): Promise<PaymentBinding[]>;
  markUnbound(normalized: string, txHash: Hex | null, at: Date): Promise<void>;
}

export interface PaymentScan {
  bindingId: number;
  chainId: number;
  /** First block scanned — pinned at bind time; nothing before it counts. */
  fromBlock: number;
  lastScannedBlock: number;
  scanStatus: 'pending' | 'ok' | 'error';
  lastError: string | null;
  scannedAt: Date | null;
}

export interface PaymentScansRepo {
  ensure(bindingId: number, chainId: number, fromBlock: number): Promise<PaymentScan>;
  get(bindingId: number, chainId: number): Promise<PaymentScan | null>;
  saveCursor(
    bindingId: number,
    chainId: number,
    lastScannedBlock: number,
    status: 'ok' | 'error',
    error?: string | null,
  ): Promise<void>;
}

/** Raw Transfer event as stored (base units as decimal string for portability). */
export interface StoredPaymentTransfer {
  chainId: number;
  txHash: Hex;
  logIndex: number;
  from: Address;
  to: Address;
  token: Address;
  valueBaseUnits: string;
  blockNumber: number;
  /** Seconds since epoch (the DB column is timestamptz). */
  timestamp: number;
}

export interface PaymentTransfersRepo {
  /** On-conflict-do-nothing per (chainId, txHash, logIndex): rescans are free. */
  insertMany(bindingId: number, transfers: StoredPaymentTransfer[]): Promise<number>;
  listByBinding(bindingId: number): Promise<StoredPaymentTransfer[]>;
  deleteByBinding(bindingId: number): Promise<void>;
}

/**
 * The payment-stamp scanner. Kept out of ChainReader because it talks to
 * different chains (BNB Chain 56 USDT + USDC) than the registry,
 * and so tests can stub the whole thing.
 */
export interface PaymentChainScanner {
  headBlock(chainId: number): Promise<number>;
  /**
   * Scans token Transfers SENT by `fromAddress` in [fromBlock, toBlock] and
   * returns them decoded, newest-first order unspecified.
   */
  scanRange(input: {
    chainId: number;
    token: Address;
    fromAddress: Address;
    fromBlock: number;
    toBlock: number;
  }): Promise<Array<Omit<StoredPaymentTransfer, 'from'>>>;
}

export interface TapeidDeps {
  config: TapeidConfig;
  reservedIndex: ReservedIndex;
  chain: ChainReader;
  names: NamesRepo;
  requests: RegistrationRequestRepo;
  cards: CardsRepo;
  sponsorship: SponsorshipRepo;
  invitationClaims: InvitationClaimsRepo;
  /** Optional for local tests; production always wires the Postgres-backed repo. */
  xActivations?: XActivationsRepo;
  purchases: PurchaseRepo;
  /** Optional in tests and older embedders; app.ts falls back to memory. */
  packageQuotes?: PackageQuotesRepo;
  certificationIntents: CertificationIntentsRepo;
  paymentBindings: PaymentBindingsRepo;
  paymentScans: PaymentScansRepo;
  paymentTransfers: PaymentTransfersRepo;
  /**
   * Payment-stamp scanner. Optional: absent when config/chains.json has no
   * payments block or in tests that never touch the passport.
   */
  paymentScanner?: PaymentChainScanner;
  /**
   * The passport indexer. Optional and injectable: production builds it in
   * index.ts from the scanner above; app.ts builds one lazily when a caller
   * did not provide it, so tests can either inject a scanner or an indexer.
   */
  passportIndexer?: import('./passport/indexer.js').PassportIndexer;
  /**
   * TapeOut reads for rule certificates (BNB Chain). Optional: absent when
   * config/chains.json has no tapeout block; the rules endpoints then report
   * certificates as not open.
   */
  tapeoutReader?: import('@tapeid/circuit').TapeoutReader;
  /** Free names already given for certificates. Optional: app.ts falls back to memory. */
  certificateBonuses?: CertificateBonusRepo;
  /**
   * 'postgres' when DATABASE_URL is set, 'memory' otherwise.
   *
   * Everything the index holds is a cache of chain facts, so a memory index is
   * not wrong — but a restart empties it, and any count read from it would look
   * like a fact about the world while actually being a fact about one process.
   * Public numbers must say which one they are.
   */
  indexKind: 'memory' | 'postgres';
  /** Injectable so tests are not time dependent. */
  clock: () => Date;
  /** Injectable so tests can assert on log lines. */
  logger?: Logger;
}
