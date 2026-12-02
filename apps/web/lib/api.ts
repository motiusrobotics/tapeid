import type { RulesCertificate, TapeIDPackage } from '@tapeid/core/browser';

/**
 * Typed client for the TapeID API.
 *
 * Every endpoint answers with the same envelope, so the front end never has to
 * guess: read `summary` to show a sentence, `data` for structure, `errors` for
 * machine readable reasons, and `meta.verified` to know whether the chain was
 * actually consulted.
 */

/**
 * Client for the TapeID API, shared by server components and client
 * components. The API is the only place the front end gets chain state from.
 */
export interface ApiSummary {
  zh: string;
  en: string;
}

export interface ApiErrorEntry {
  code: string;
  message: string;
}

export interface ApiMeta {
  asOf: string;
  chain: string;
  chainId: number;
  verified: boolean;
  root: string;
}

export interface ApiEnvelope<T> {
  summary: ApiSummary;
  data: T;
  errors: ApiErrorEntry[];
  meta: ApiMeta;
}

export interface PriceQuote {
  tier: 'free' | 'premium';
  tierId: string;
  priceUsd: number;
  currency: string;
  active: boolean;
}

export interface AvailabilityData {
  label: string | null;
  fullName: string | null;
  available: boolean | null;
  policyOk: boolean;
  onChainFree: boolean | null;
  price: PriceQuote | null;
  units: number | null;
  reserved: { category: string; appealable: boolean } | null;
  /** Null when the query did not say who is asking (no ?owner=). */
  invited: boolean | null;
  /** D19: what this wallet would pay to buy rather than claim. Display-only. */
  purchase: { kind: string; priceUsd: number } | null;
  /** Genesis offer: whether this wallet's rule certificate makes this name free. */
  certificateBonus?: { ok: boolean; code?: string; message?: string } | null;
  suggestions: string[];
}

export interface ClaimData {
  label: string;
  fullName: string;
  owner: `0x${string}`;
  node?: `0x${string}`;
  txHash: `0x${string}` | null;
  tier: string;
  alreadyRegistered: boolean;
}

/**
 * A card as the API serves it: only the fields the owner published, plus the
 * content hash so a reader can verify the record independently.
 */
export interface RedactedCard {
  name?: string;
  address?: string;
  description?: string;
  image?: string;
  services?: Array<{ name: string; endpoint: string; version?: string }>;
  x402Support?: boolean;
  active?: boolean;
  registrations?: Array<{ agentId: number; agentRegistry: string }>;
  supportedTrust?: string[];
  owner?: string;
  host?: string;
  contact?: string;
  payoutAddress?: string;
  trackRecordEndpoint?: string;
  agentId?: string;
  contentHash?: string;
  /** Rule certificate (`tapeid.rules`). Always public when present. */
  rules?: RulesCertificate;
  cardVersion?: number;
  circuits?: TapeIDPackage['circuits'];
}

export interface NameData {
  label: string;
  fullName: string;
  owner: `0x${string}` | null;
  card: RedactedCard | null;
  /** Canonical multi-circuit identity package derived from the signed card. */
  package?: TapeIDPackage | null;
  /** D18: genesis cover number, only for a card-publishing name in the first 1,000. */
  genesis?: { number: number } | null;
  trackRecord: unknown | null;
  index?: { tier: string; registeredAt: string; registeredVia: string } | null;
  /** Payment-stamp summary; count/band are null when no address is bound. */
  passport?: { bound: boolean; count: number | null; band: number | null; paymentAddress: string | null };
  socialActivation?: {
    scheme: string;
    active: boolean;
    xHandle: string;
    postUrl: string;
    activatedAt: string | null;
  } | null;
}

export type RequestStatus = 'pending' | 'confirmed' | 'expired' | 'rejected';

export interface RequestData {
  requestId: string;
  label: string;
  fullName: string;
  status: RequestStatus;
  requestedFor: string;
  requestedByHost: string | null;
  expiresAt: string;
  confirmedAt: string | null;
}

export interface PublicConfig {
  productName: string;
  /** Localized in the page layer; English remains the fallback. */
  tagline: { en: string; zh?: string };
  rootName: string;
  siteUrl: string;
  supportEmail: string;
  legalDisclaimer: { en: string; zh?: string };
  exampleLabel: string;
  chain: { name: string; chainId: number; explorer: string | null };
  registrar: string | null;
  l2Registry: string | null;
  packageCheckout: string | null;
  packageMarket: string | null;
  usdc: string | null;
  /** D19: null unless the paid rail is enabled. Everything a payer needs. */
  payment: {
    currency: string;
    priceUsd: number | null;
    mode: 'erc20' | 'native';
    nativePrice: string | null;
    token: string;
    tokenDecimals: number;
    treasury: string;
    quoteTtlMinutes: number;
    additionalNameEnabled: boolean;
    additionalNameUsd: number | null;
  } | null;
  pricing: {
    currency: string;
    freeMinUnits: number;
    lengthMetric: 'display-width' | 'code-points';
    premiumTiers: Array<{
      id: string;
      minUnits: number;
      maxUnits: number;
      priceUsd: number;
      sellable: boolean;
    }>;
    certificationMonthlyUsd: number;
  };
  limits: {
    freeNamesPerWallet: number;
    minLabelUnits: number;
    maxLabelBytes: number;
    confirmTokenTtlMinutes: number;
  };
  features: {
    cards: boolean;
    trackRecord: boolean;
    premiumPurchase: boolean;
    packageCheckout: boolean;
    packageMarket: boolean;
    aiRegistration: boolean;
  };
  freeClaimSocial?: {
    officialPostUrl: string;
    postTemplate?: {
      en: string;
      zh?: string;
    };
    requiredHashtags: string[];
    requiredMentions: string[];
    requiredText: string[];
    maxClaimsTotal: number;
    maxClaimsPerDay: number;
  } | null;
}

/** Used when the API cannot be reached so the landing page still renders. */
export const FALLBACK_CONFIG: PublicConfig = {
  productName: 'TapeID',
  tagline: {
    en: 'A wallet gives AI hands. TapeID gives it limits.',
  },
  rootName: 'tapeid.eth',
  siteUrl: 'https://tapeid.xyz',
  supportEmail: 'support@tapeid.xyz',
  legalDisclaimer: {
    en: 'TapeID is an independent X Layer × TapeOut hackathon project built on TapeOut and X Layer. It is not an official product of TapeOut or OKX.',
  },
  exampleLabel: 'atlas',
  // This fallback mirrors config/chains.json and contains no inherited deployment addresses.
  chain: { name: 'xlayer', chainId: 196, explorer: 'https://www.oklink.com/xlayer' },
  registrar: null,
  l2Registry: null,
  packageCheckout: null,
  packageMarket: null,
  usdc: null,
  // Paid purchase (D19) is off in the fallback: the API only publishes this
  // block when the rail is enabled, and a stale fallback must not promise a
  // checkout that is closed.
  payment: null,
  pricing: {
    currency: 'OKB',
    freeMinUnits: 5,
    lengthMetric: 'display-width',
    // Mirrors config/pricing.json (D15). It cannot be empty: the landing page is
    // prerendered, and when the API is not reachable at build time the page falls
    // back to this object — which is how the price ladder rendered as a blank
    // space on a page that looked fine. `brandSurfaces.test.ts` compares these
    // against the config file on every test run.
    premiumTiers: [
      { id: 'tier-1', minUnits: 1, maxUnits: 1, priceUsd: 500, sellable: false },
      { id: 'tier-2', minUnits: 2, maxUnits: 2, priceUsd: 100, sellable: false },
      { id: 'tier-3', minUnits: 3, maxUnits: 3, priceUsd: 20, sellable: false },
      { id: 'tier-4', minUnits: 4, maxUnits: 4, priceUsd: 5, sellable: false },
    ],
    certificationMonthlyUsd: 5,
  },
  limits: {
    freeNamesPerWallet: 1,
    minLabelUnits: 1,
    maxLabelBytes: 255,
    confirmTokenTtlMinutes: 15,
  },
  features: {
    cards: false,
    trackRecord: false,
    premiumPurchase: false,
    packageCheckout: false,
    packageMarket: false,
    aiRegistration: true,
  },
  freeClaimSocial: null,
};

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
  }
}

export function apiBaseUrl(): string {
  // In the browser: same origin, always. The site and the API are served from
  // one host (`/v1/` is a path, not a domain), so a relative URL works wherever
  // the page was loaded from. That is not a detail — the first version baked in
  // `https://gw.tapeid.xyz` at build time, and when that DNS record briefly
  // disappeared, every button on the site stopped working while the site itself
  // still loaded, which is the most confusing possible failure.
  //
  // On the server: TAPEID_API_URL, because a server component talking to
  // localhost should not take a round trip through the public hostname.
  // NEXT_PUBLIC_API_URL is still honoured if somebody sets it on purpose, for a
  // deployment that really does split the two.
  if (typeof window !== 'undefined') {
    const override = process.env.NEXT_PUBLIC_API_URL;
    return override ? override.replace(/\/$/, '') : '';
  }
  const base = process.env.TAPEID_API_URL ?? 'http://localhost:3001';
  return base.replace(/\/$/, '');
}

interface RequestOptions {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  options: RequestOptions = {},
): Promise<ApiEnvelope<T>> {
  const doFetch = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);

  try {
    const response = await doFetch(apiBaseUrl() + path, {
      ...init,
      signal: controller.signal,
      headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    });

    let payload: ApiEnvelope<T>;
    try {
      payload = (await response.json()) as ApiEnvelope<T>;
    } catch {
      throw new ApiError('BAD_RESPONSE', `The service returned something unreadable (HTTP ${response.status})`, response.status);
    }

    if (!response.ok && (!payload.errors || payload.errors.length === 0)) {
      throw new ApiError(
        'HTTP_ERROR',
        payload.summary?.en ?? `Request failed (HTTP ${response.status})`,
        response.status,
      );
    }
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof Error && error.name === 'AbortError') {
      throw new ApiError('TIMEOUT', 'The service took too long to answer. Try again shortly.', 0);
    }
    throw new ApiError('NETWORK', 'Could not reach the name service. Check your connection or try again.', 0);
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * `owner` is optional: with it the answer also says whether *this wallet* may
 * take the name, which is how an invited wallet learns a 3–4 character name is
 * free for it.
 */
export function checkAvailability(
  name: string,
  owner?: string | null,
  options?: RequestOptions,
  xHandle?: string | null,
  certificate?: string | null,
) {
  const params = new URLSearchParams();
  if (owner) params.set('owner', owner);
  if (xHandle) params.set('x', xHandle);
  if (certificate) params.set('certificate', certificate);
  const query = params.size > 0 ? `?${params.toString()}` : '';
  return request<AvailabilityData>(
    `/v1/names/${encodeURIComponent(name)}/available${query}`,
    {},
    options,
  );
}

export function fetchName(name: string, options?: RequestOptions) {
  return request<NameData>(`/v1/names/${encodeURIComponent(name)}`, {}, options);
}

export interface RetentionBucket {
  days: number;
  eligible: number;
  returned: number;
  rate: number | null;
}

export interface MetricsData {
  chain: {
    names: number | null;
    firstRegisteredBlock: number | null;
    owners: number;
    error: string | null;
    howToCheck: string;
  };
  index: { kind: 'memory' | 'postgres'; names: number; owners: number; warning?: string };
  namesWithCard: number;
  budget?: {
    freeNamesTotalCap: number;
    sponsoredToday: number;
    platformPerDay: number;
    sponsoredLifetime: number;
    estimatedSpentUsd: number;
    totalCapUsd: number;
    sponsorBalanceEth: number | null;
    note: string;
  };
  byTier: Record<string, number>;
  byChannel: Record<string, number>;
  byStatus: Record<string, number>;
  firstRegisteredAt: string | null;
  purchases?: {
    settled: number;
    revenueUsd: number;
    currency: string;
    lastSettledAt: string | null;
    note: string;
  };
  dailyRegistrations?: Array<{ date: string; registrations: number }>;
  retention?: {
    d1: RetentionBucket;
    d7: RetentionBucket;
    note: string;
  };
  certificationIntents?: { total: number; last7Days: number; note: string };
  notMeasured: Array<{ id: string; metric: string; why: string }>;
}

export function fetchMetrics(options?: RequestOptions) {
  return request<MetricsData>('/v1/metrics', {}, options);
}

export interface InvitationsData {
  campaign: string | null;
  opens: string | null;
  closes: string | null;
  issued: number;
  claimed: number;
  remaining: number;
  rule: { min: number; max: number } | null;
  claimsSource: 'memory' | 'postgres';
  noteEn: string;
}

/** Counts only — the API never publishes which wallets or handles are invited. */
export function fetchInvitations(options?: RequestOptions) {
  return request<InvitationsData>('/v1/invitations', {}, options);
}

export function fetchRequest(id: string, options?: RequestOptions) {
  return request<RequestData>(`/v1/requests/${encodeURIComponent(id)}`, {}, options);
}

export interface ClaimPayload {
  label: string;
  owner: string;
  deadline: number;
  signature: string;
  via?: 'web' | 'mcp';
  requestId?: string | null;
  confirmToken?: string | null;
  /** Proves the X login behind an X-handle invitation, when that is the path. */
  privyAccessToken?: string | null;
  /** Genesis offer: the rule-certificate circuit that pays for a four-character name. */
  certificateCircuitId?: string | null;
  /** Public X post proving the free-claim social activation. */
  xPostUrl?: string | null;
}

export function submitClaim(payload: ClaimPayload, options?: RequestOptions) {
  return request<ClaimData>(
    '/v1/names/claim',
    { method: 'POST', body: JSON.stringify(payload) },
    options,
  );
}

export interface FreeClaimPreflightData {
  label: string;
  owner: string;
  registrar: string;
  deadline: number;
  typedData: {
    domain: {
      name: string;
      version: string;
      chainId: number;
      verifyingContract: string;
    };
    types: {
      Register: Array<{ name: string; type: string }>;
    };
    primaryType: 'Register';
    message: { label: string; owner: string; deadline: number };
  };
  xHandle: string;
  userPaysGas: true;
}

export function preflightFreeClaim(
  payload: { label: string; owner: string; xPostUrl: string },
  options?: RequestOptions,
) {
  return request<FreeClaimPreflightData>(
    '/v1/names/claim/preflight',
    { method: 'POST', body: JSON.stringify(payload) },
    { timeoutMs: 20000, ...options },
  );
}

export function confirmDirectClaim(
  payload: {
    label: string;
    owner: string;
    txHash: string;
    xPostUrl: string;
  },
  options?: RequestOptions,
) {
  return request<ClaimData>(
    '/v1/names/claim/confirm-direct',
    { method: 'POST', body: JSON.stringify(payload) },
    { timeoutMs: 20000, ...options },
  );
}

/**
 * Certification is not running yet; this only adds a contact to the list of
 * people to tell when it opens. The API stores the contact privately and
 * publishes counts alone.
 */
export function submitCertificationIntent(
  payload: { contact: string; note?: string },
  options?: RequestOptions,
) {
  return request<{ ok: boolean; totalIntents: number }>(
    '/v1/certification/intent',
    { method: 'POST', body: JSON.stringify(payload) },
    options,
  );
}

export interface PurchaseQuoteData {
  quoteId: string;
  label: string;
  fullName: string;
  kind: string;
  priceUsd: number;
  currency: string;
  amountBaseUnits: string;
  token: string;
  tokenDecimals: number;
  treasury: string;
  chainId: number;
  payer: string;
  expiresAt: string;
  registerTypedDataHint: { domain: unknown; primaryType: 'Register' } | null;
}

/** D19: locks a price for one label and payer. No invitation is consulted. */
export function requestPurchaseQuote(
  payload: { label: string; owner: string },
  options?: RequestOptions,
) {
  return request<PurchaseQuoteData>(
    '/v1/names/purchase/quote',
    { method: 'POST', body: JSON.stringify(payload) },
    options,
  );
}

export interface PurchaseData {
  label: string;
  fullName: string;
  owner: string;
  txHash: string | null;
  paymentTxHash: string;
  quoteId: string;
  tier: string;
  paid: boolean;
  alreadyRegistered: boolean;
}

export interface PurchasePayload {
  label: string;
  owner: string;
  deadline: number;
  signature: string;
  quoteId: string;
  paymentTxHash: string;
}

/** Settles a purchase: the API verifies the USDT transfer before registering. */
export function submitPurchase(payload: PurchasePayload, options?: RequestOptions) {
  return request<PurchaseData>(
    '/v1/names/purchase',
    { method: 'POST', body: JSON.stringify(payload) },
    options,
  );
}

export interface PublishCardPayload {
  card: unknown;
  expiration: number;
  signer: string;
  signature: string;
}

export interface PublishCardData {
  label: string;
  fullName: string;
  txHash: `0x${string}`;
  contentHash: `0x${string}`;
  recordBytes: number;
  visibility: Record<string, string>;
  warnings: string[];
}

export function publishCard(name: string, payload: PublishCardPayload, options?: RequestOptions) {
  return request<PublishCardData>(
    `/v1/names/${encodeURIComponent(name)}/card`,
    { method: 'PUT', body: JSON.stringify(payload) },
    options,
  );
}

/* ------------------------------------------------------------------ */
/* Payment stamps (roadmap phase 1)                                    */
/* ------------------------------------------------------------------ */

export interface PassportStats {
  count: number;
  counterparties: number;
  totalUsd: number;
  band: number;
  firstAt: number | null;
  lastAt: number | null;
  chains: number[];
}

export interface PassportProof {
  chainId: number;
  txHash: string;
  logIndex: number;
  to: string;
  usd: number;
  timestamp: number;
  explorerUrl?: string;
}

export interface PassportData {
  name: string;
  bound: boolean;
  everBound: boolean;
  unboundAt: string | null;
  stats: PassportStats | null;
  proofs: PassportProof[];
  stale: boolean;
  rules: {
    minTransferUsd: number;
    perCounterpartyPerDayCap: number;
    cumulativeBandsUsd: number[];
    chains: Array<{ name: string; chainId: number; tokenSymbol: string }>;
    notes: string[];
  };
}

/**
 * Public and free. Read from the browser, not from a server component: the API
 * rate limits per IP, and a server-side fetch would spend one visitor's budget
 * on behalf of every visitor.
 */
export function fetchPassport(name: string, options?: RequestOptions) {
  return request<PassportData>(`/v1/passport/${encodeURIComponent(name)}`, {}, options);
}

export interface BindPaymentAddressPayload {
  address: string;
  signer: string;
  signature: string;
  expiration: number;
}

export interface BindPaymentAddressData {
  label: string;
  paymentAddress?: string;
  unbound?: boolean;
  txHash: string;
  countsFromNow?: boolean;
}

export function bindPaymentAddress(
  name: string,
  payload: BindPaymentAddressPayload,
  options?: RequestOptions,
) {
  return request<BindPaymentAddressData>(
    `/v1/names/${encodeURIComponent(name)}/payment-address`,
    { method: 'PUT', body: JSON.stringify(payload) },
    options,
  );
}

export async function fetchConfig(options?: RequestOptions): Promise<PublicConfig> {
  try {
    const payload = await request<PublicConfig>('/v1/config', {}, options);
    return payload.data ?? FALLBACK_CONFIG;
  } catch {
    // The landing page must render even when the API is down.
    return FALLBACK_CONFIG;
  }
}

export interface OwnedName {
  label: string;
  fullName: string;
  owner: string;
  txHash: string | null;
  blockNumber: number;
}

export interface OwnedNamesData {
  owner: string;
  count: number;
  names: OwnedName[];
  rootName: string;
}

/** The names a wallet holds, read from the registrar's events. */
export async function fetchOwnedNames(owner: string, options?: RequestOptions) {
  return request<OwnedNamesData>(`/v1/names?owner=${encodeURIComponent(owner)}`, {}, options);
}


/* ── Rule certificates ─────────────────────────────────────────────────── */

export interface RulesCircuitData {
  circuit: {
    template: string;
    title: { en: string; zh?: string };
    sentence: { en: string; zh?: string };
    inputs: Array<{ name: string; bits: number; about?: string }>;
    outputs: Array<{ name: string; bits: number }>;
    gates: number;
    depth: number;
    cases: number;
    bytes: string;
  };
  tapeout: {
    chainId: number;
    factory: string;
    processor: string | null;
    transistors: string | null;
    ready: boolean;
    prices: { transistors: string; mintPriceWei: string; protocolFeeWei: string; tapeoutFeeWei: string } | null;
  } | null;
  /** Genesis offer: one free four-character name per certificate, first `cap` only. */
  bonus?: { open: boolean; units: number; given: number; cap: number } | null;
  notes: string[];
}

export function fetchRulesCircuit(options?: RequestOptions) {
  return request<RulesCircuitData>('/v1/rules', {}, options);
}

export interface RulesTransaction {
  step: 'approve-nand-token' | 'buy-nand' | 'tapeout';
  chainId: number;
  to: string;
  data: string;
  value: string;
  note: string;
  nandNeeded?: number;
}

export interface RulesTransactionsData {
  wallet: string;
  nandNeeded: number;
  nandHeld: string;
  totalValueWei: string;
  transactions: RulesTransaction[];
}

export function prepareRulesTransactions(wallet: string, options?: RequestOptions) {
  return request<RulesTransactionsData>(
    '/v1/rules/transactions',
    { method: 'POST', body: JSON.stringify({ wallet }) },
    { timeoutMs: 20000, ...options },
  );
}

export interface RulesRecordEntry {
  txHash: string;
  logIndex: number;
  to: string;
  usd: number;
  timestamp: number;
  day: string;
  spentBeforeUsd: number;
  tokenSymbol?: string;
  inputs: { amount: number; left_today: number; payee_known: number; human_ok: number };
  answer: { word: number; allow: number; ask_human: number; verdict: 'ok' | 'ask' | 'over' };
  explorerUrl?: string;
}

export interface RulesData {
  name: string;
  owner?: string;
  certificate: RulesCertificate | null;
  problems?: string[];
  circuit?: { gates: number; bytes: string };
  check?: {
    ok: boolean;
    bytesMatch: boolean;
    answersChecked: number;
    answersMatch: boolean;
    circuitOwner: string | null;
    ownerMatches: boolean | null;
    problems: string[];
  } | null;
  bound?: boolean;
  record?: {
    summary: { total: number; ok: number; ask: number; over: number; firstAt: number | null; lastAt: number | null };
    entries: RulesRecordEntry[];
  } | null;
  notes?: string[];
}

/** Public and free; read from the browser for the same reason as the passport. */
export function fetchRules(name: string, options?: RequestOptions) {
  return request<RulesData>(`/v1/rules/${encodeURIComponent(name)}`, {}, { timeoutMs: 20000, ...options });
}

/* ── Identity packages ─────────────────────────────────────────────────── */

export interface PackageTemplate {
  role: string;
  template: string;
  category: string;
  title: { en: string; zh?: string };
  sentence: { en: string; zh?: string };
  priceUsd: number;
  inputs: Array<{ name: string; bits: number; about?: string }>;
  outputs: Array<{ name: string; bits: number; about?: string }>;
  gates: number;
  depth: number;
  cases: number;
}

export interface PackageTemplatesData {
  templates: PackageTemplate[];
}

export function fetchPackageTemplates(options?: RequestOptions) {
  return request<PackageTemplatesData>('/v1/package-templates', {}, options);
}

export interface PackageQuoteCircuit {
  role: string;
  template: string;
  priceUsd: number;
}

export interface PackageQuoteData {
  id: string;
  label: string;
  fullName: string;
  owner: string;
  circuits: PackageQuoteCircuit[];
  namePriceUsd: number;
  circuitsPriceUsd: number;
  totalUsd: number;
  priceUsd: number;
  currency: string;
  paymentMode?: 'erc20' | 'native';
  nativePrice?: string | null;
  chainId: number;
  status: 'open' | 'settled' | 'cancelled' | 'expired';
  expiresAt: string;
  createdAt: string;
}

export function requestPackageQuote(
  payload: { label: string; owner: string; templates: string[] },
  options?: RequestOptions,
) {
  return request<PackageQuoteData>(
    '/v1/packages/quote',
    { method: 'POST', body: JSON.stringify(payload) },
    { timeoutMs: 20000, ...options },
  );
}

export function fetchPackageQuote(id: string, options?: RequestOptions) {
  return request<PackageQuoteData>(`/v1/packages/quotes/${encodeURIComponent(id)}`, {}, options);
}

export function cancelPackageQuote(id: string, owner: string, options?: RequestOptions) {
  return request<PackageQuoteData>(
    `/v1/packages/quotes/${encodeURIComponent(id)}/cancel`,
    { method: 'POST', body: JSON.stringify({ owner }) },
    options,
  );
}

export interface PackageCheckoutCircuit {
  netlist: `0x${string}`;
  nIn: number;
  nOut: number;
}

export interface PackageCheckoutData {
  quoteId: string;
  label: string;
  owner: string;
  checkout: string;
  chainId: number;
  to: string;
  value: string;
  paymentMode: 'erc20' | 'native';
  paymentToken: string;
  treasury: string;
  paymentAmount: string;
  paymentDecimals: number;
  processor: string;
  upgradeExistingName: boolean;
  order: {
    buyer: string;
    label: string;
    paymentToken: string;
    treasury: string;
    paymentAmount: string;
    circuitsHash: `0x${string}`;
    deadline: string;
  };
  circuits: PackageCheckoutCircuit[];
  quoteSignature: `0x${string}`;
  registerDeadline: number;
  registerTypedData: {
    domain: {
      name: string;
      version: string;
      chainId: number;
      verifyingContract: string;
    };
    types: {
      Register: Array<{ name: string; type: string }>;
    };
    primaryType: 'Register';
    message: { label: string; owner: string; deadline: number };
  } | null;
}

export function preparePackageCheckout(
  quoteId: string,
  owner: string,
  registerDeadline: number,
  options?: RequestOptions,
) {
  return request<PackageCheckoutData>(
    `/v1/packages/quotes/${encodeURIComponent(quoteId)}/checkout`,
    { method: 'POST', body: JSON.stringify({ owner, registerDeadline }) },
    { timeoutMs: 30000, ...options },
  );
}

export interface PackageSettlementData {
  quoteId: string;
  label: string;
  fullName: string;
  owner: string;
  node: string;
  txHash: string;
  circuitIds: string[];
}

export function settlePackageCheckout(
  quoteId: string,
  owner: string,
  txHash: string,
  options?: RequestOptions,
) {
  return request<PackageSettlementData>(
    `/v1/packages/quotes/${encodeURIComponent(quoteId)}/settle`,
    { method: 'POST', body: JSON.stringify({ owner, txHash }) },
    { timeoutMs: 30000, ...options },
  );
}

export interface PackageEvaluationData {
  name: string;
  owner: string;
  decision: 'allow' | 'ask' | 'deny' | 'unproven' | 'computed';
  receiptHash: `0x${string}`;
  results: Array<{
    circuit: { role: string; template: string; processor: string; circuitId: string };
    decision: string;
    inputWord?: number;
    output?: Record<string, number>;
    reason?: string;
  }>;
  note: string;
}

export function evaluatePackage(
  name: string,
  payload: {
    role?: string;
    payment?: { amountUsd: number; spentTodayUsd: number; payee: string; humanApproved?: boolean };
    inputs?: Record<string, number>;
  },
  options?: RequestOptions,
) {
  return request<PackageEvaluationData>(
    `/v1/packages/${encodeURIComponent(name)}/evaluate`,
    { method: 'POST', body: JSON.stringify(payload) },
    { timeoutMs: 20000, ...options },
  );
}

export interface PackageInterpretData {
  current: RulesCertificate;
  changes: Record<string, unknown> | null;
  proposed?: RulesCertificate;
  requiresNewCircuit: boolean;
  requiresOwnerSignature?: boolean;
}

export function interpretPackageChange(
  name: string,
  instruction: string,
  options?: RequestOptions,
) {
  return request<PackageInterpretData>(
    `/v1/packages/${encodeURIComponent(name)}/interpret`,
    { method: 'POST', body: JSON.stringify({ instruction }) },
    options,
  );
}

export interface PackageMarketListing {
  id: string;
  seller: string;
  nameRegistry: string;
  nameTokenId: string;
  paymentToken: string;
  priceBaseUnits: string;
  priceDecimal: number;
  expiresAt: number;
  fullName: string | null;
  circuits: Array<{ processor: string; circuitId: string }>;
}

export function fetchPackageListings(options?: RequestOptions) {
  return request<{ listings: PackageMarketListing[] }>(
    '/v1/market/listings',
    {},
    { timeoutMs: 30000, ...options },
  );
}
