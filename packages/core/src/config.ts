import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { TapeIDError } from './errors.js';

export interface BrandConfig {
  productName: string;
  tagline: { en: string; zh: string };
  siteUrl: string;
  supportEmail: string;
  /** Root name every label sits under, e.g. `tapeid.eth` (names display as `alice.tapeid.eth`). */
  rootName: string;
  legalDisclaimer: { en: string; zh: string };
  naming: { subnameSuffix: string; exampleLabel: string };
  /** Fallback identity if the primary brand has to be retired. See docs/decisions.md D7. */
  backupBrand?: { productName: string; rootName: string; siteUrl: string };
}

export interface ChainInfo {
  name: string;
  chainId: number;
  rpcEnv: string;
  /** Public RPC used when the `rpcEnv` variable is not set. */
  rpcDefault?: string;
  explorer?: string;
  durinRegistryFactory?: string;
  durinL1Resolver?: string;
  l2Registry?: string;
  registrar?: string;
  /** Atomic name + circuit checkout deployed for this chain. */
  packageCheckout?: string;
  /** Atomic whole-package resale market deployed for this chain. */
  packageMarket?: string;
  usdc?: string;
  /** Resolved from `rpcEnv` at load time. */
  rpcUrl?: string;
}

export interface ChainsConfig {
  l1: ChainInfo;
  l2: ChainInfo;
  l2Testnet: ChainInfo;
  /**
   * Payment-stamp scanning chains (roadmap phase 1). Optional so older config
   * dirs keep loading; the passport feature is off when absent.
   */
  payments?: PaymentsChainsConfig;
  /** TapeOut contracts used for rule certificates. Optional: absent means certificates are off. */
  tapeout?: TapeoutChainConfig;
}

export interface TapeoutChainConfig {
  chainId: number;
  /** TapeOut's processor factory. */
  factory: string;
  /** The TapeID processor (empty until created on TapeOut). */
  processor: string;
  /** Its transistor contract (NAND is token 0). */
  transistors: string;
  nandTokenId: number;
  /** Fallbacks shown before the chain is read, in wei. */
  tapeoutFeeWei: string;
  protocolFeeWei: string;
  /** Canonical free-tier Guard circuit, once taped out. */
  defaultCircuitId?: string;
  /** Default terms for a free name that references the canonical Guard. */
  defaultRules?: {
    unitUsd: number;
    dailyBudgetUsd: number;
    payees: string[];
  };
}

/** One stablecoin whose outgoing transfers count as payment stamps. */
export interface PaymentChainInfo {
  name: string;
  chainId: number;
  rpcEnv: string;
  rpcDefault: string;
  /** ERC-20 token address (USDT or USDC on BNB Chain). */
  token: string;
  tokenSymbol: string;
  decimals: number;
  /** Stablecoins are treated as $1; kept explicit so a non-pegged token is a config change, not a code change. */
  usdPerToken: number;
  explorer?: string;
  /** From scripts/payment-rpc-probe.mjs — the largest range the RPC answers two-topic getLogs at. */
  scanChunkBlocks: number;
  /** Resolved from `rpcEnv` (falling back to `rpcDefault`) at load time. */
  rpcUrl?: string;
}

export interface PaymentsChainsConfig {
  chains: PaymentChainInfo[];
}

/**
 * Public rules for what counts as a payment stamp. Published in every
 * passport response (config/payments.json) so readers never have to trust a
 * number they cannot check the rules for.
 */
export interface PaymentsRulesConfig {
  enabled: boolean;
  minTransferUsd: number;
  perCounterpartyPerDayCap: number;
  counterpartyWhitelist: string[];
  /** Cumulative USD thresholds defining the published amount bands. */
  cumulativeBandsUsd: number[];
  /** How many recent transfer proofs a passport response includes. */
  maxProofs: number;
  /** SWR freshness window for the scan index (seconds). */
  freshSeconds: number;
}

export interface PremiumTier {
  id: string;
  minCodePoints: number;
  maxCodePoints: number;
  priceUsd: number;
  status: string;
}

/**
 * D19: paid purchase configuration. All real money is USDT on the L2; the
 * registrar contract never touches money — buyers transfer the quoted amount
 * to `treasury` and the API verifies the Transfer before sponsoring the
 * registration.
 */
export interface PurchaseConfig {
  enabled: boolean;
  currency: string;
  /** Human-facing USD list price for the base package. */
  priceUsd?: number;
  /** Native checkout avoids an ERC-20 approval; token remains for package resale. */
  mode?: 'erc20' | 'native';
  /** Fixed native platform price in whole coin units, e.g. 0.005. */
  nativePrice?: string;
  /** ERC-20 token buyers pay with (USDT on BNB Chain). */
  token: string;
  tokenDecimals: number;
  /** Receive-only project address. Key lives in `.secrets/treasury.txt`, never on the server. */
  treasury: string;
  /** How long a purchase quote locks the label and price (minutes). */
  quoteTtlMinutes: number;
  /** Whether the second+ long name per wallet is sellable at `additionalName.priceUsd`. */
  additionalNameEnabled: boolean;
}

export interface PricingConfig {
  currency: string;
  freeTier: { minUnits: number };
  premiumTiers: PremiumTier[];
  purchase?: PurchaseConfig;
  additionalName?: { priceUsd: number };
  certification: { monthlyUsd: number; status: string; phase: number };
  /** A free short name for each taped-out rule certificate. */
  certificateBonus?: { enabled: boolean; units: number; cap: number; label?: string };
}

export interface LimitsConfig {
  freeNamesPerWallet: number;
  /** First-stage allocation: free claims stop when this many names are issued. */
  freeNamesTotalCap: number;
  /** 'display-width' counts East Asian wide characters as two columns. */
  lengthMetric: 'display-width' | 'code-points';
  minLabelUnitsPremium: number;
  /** Longest label allowed, in the configured metric. Absent means only maxLabelBytes applies. */
  maxLabelUnits?: number;
  maxLabelBytes: number;
  labelPolicy: {
    /** Only a-z, 0-9 and hyphens. */
    asciiOnly?: boolean;
    allowEmoji: boolean;
    disallowMixedConfusableScripts: boolean;
    disallowEdgeHyphen: boolean;
  };
  sponsorship: {
    perWalletPerDay: number;
    perWalletLifetime: number;
    platformPerDay: number;
    platformTotalCapUsd: number;
    estimatedGasUsdPerName: number;
    /**
     * Free claims require a verifiable X post. This is the StonkBrokers-style
     * activation gate: the NFT can exist, but it is not Active until the
     * current owner proves the social action from a bound X account.
     */
    xCampaign?: {
      enabled: boolean;
      officialPostUrl: string;
      /** Localized text prefilled into X's composer; the client appends the campaign URL. */
      postTemplate?: {
        en: string;
        zh?: string;
      };
      requiredHashtags: string[];
      requiredMentions: string[];
      requiredText: string[];
      maxClaimsTotal: number;
      maxClaimsPerDay: number;
    };
  };
  registrationRequest: {
    confirmTokenTtlMinutes: number;
    maxOpenRequestsPerHost: number;
    maxOpenRequestsPerOwner: number;
  };
  rateLimits: {
    availabilityPerMinutePerIp: number;
    claimPerHourPerWallet: number;
    claimPerHourPerIp: number;
    mcpRequestsPerHourPerHost: number;
    certificationIntentsPerHourPerIp: number;
    /** Payment-address binds (and unbinds) per wallet per hour. */
    paymentBindPerHourPerWallet: number;
    /** Passport reads per IP per hour. */
    passportPerHourPerIp: number;
  };
  /** D19: caps for the paid purchase rail (paid names bypass the free-claim quota). */
  purchase?: {
    perDayPerWallet: number;
    maxOpenQuotesPerOwner: number;
  };
}

export interface ReservedCategory {
  note?: string;
  labels: string[];
  patterns: string[];
}

export interface ReservedConfig {
  version: number;
  reviewStatus?: string;
  categories: Record<string, ReservedCategory>;
  appeal?: { allowed: boolean; channel: string; slaHours: number };
}

export interface TapeidConfig {
  configDir: string;
  brand: BrandConfig;
  chains: ChainsConfig;
  pricing: PricingConfig;
  limits: LimitsConfig;
  reserved: ReservedConfig;
  /** D17: who may take a three or four character name for free. */
  invitations: InvitationsConfig;
  /** Payment-stamp rules (config/payments.json). Optional; absent means the feature is off. */
  payments?: PaymentsRulesConfig;
  /** Origins allowed to call the API from a browser. Config, not code. */
  allowedOrigins: string[];
}

export interface InvitationsConfig {
  campaign?: string;
  opens?: string | null;
  closes?: string | null;
  rules?: { freeLabelUnits?: { min: number; max: number } };
  invitations: Invitation[];
}

import type { Invitation } from './invitations.js';

export interface LoadConfigOptions {
  configDir?: string;
  env?: Record<string, string | undefined>;
}

function readJson<T>(path: string): T {
  if (!existsSync(path)) {
    throw new TapeIDError('INVALID_CONFIG', `config file not found: ${path}`, { path });
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as T;
  } catch (error) {
    throw new TapeIDError('INVALID_CONFIG', `config file is not valid JSON: ${path}`, {
      path,
      cause: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Walks upwards looking for `config/brand.json`. Lets every app and script load
 * the same config without hardcoding a relative path.
 */
export function findRepoRoot(startDir: string = process.cwd()): string {
  let current = resolve(startDir);
  for (let depth = 0; depth < 12; depth += 1) {
    if (existsSync(join(current, 'config', 'brand.json'))) return current;
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  throw new TapeIDError('INVALID_CONFIG', `could not find repo root from ${startDir}`, { startDir });
}

export function resolveConfigDir(options: LoadConfigOptions = {}): string {
  const env = options.env ?? process.env;
  if (options.configDir) return resolve(options.configDir);
  if (env.TAPEID_CONFIG_DIR) return resolve(env.TAPEID_CONFIG_DIR);
  return join(findRepoRoot(), 'config');
}

function applyEnvOverrides(config: TapeidConfig, env: Record<string, string | undefined>): TapeidConfig {
  const brand = { ...config.brand };
  if (env.TAPEID_BRAND) brand.productName = env.TAPEID_BRAND;

  const withRpc = (chain: ChainInfo): ChainInfo => ({
    ...chain,
    rpcUrl: env[chain.rpcEnv] ?? chain.rpcUrl ?? chain.rpcDefault,
  });

  const l2 = withRpc(config.chains.l2);
  const l2Testnet = withRpc(config.chains.l2Testnet);
  const l1 = withRpc(config.chains.l1);

  const payments = config.chains.payments
    ? {
        ...config.chains.payments,
        chains: config.chains.payments.chains.map((chain) => ({
          ...chain,
          rpcUrl: env[chain.rpcEnv] ?? chain.rpcUrl ?? chain.rpcDefault,
        })),
      }
    : undefined;

  const tapeout = config.chains.tapeout
    ? {
        ...config.chains.tapeout,
        chainId: env.TAPEID_TAPEOUT_CHAIN_ID
          ? Number(env.TAPEID_TAPEOUT_CHAIN_ID)
          : config.chains.tapeout.chainId,
        processor: env.TAPEID_RULES_PROCESSOR ?? config.chains.tapeout.processor,
        transistors: env.TAPEID_RULES_TRANSISTORS ?? config.chains.tapeout.transistors,
      }
    : undefined;

  if (env.TAPEID_L2_REGISTRY) l2.l2Registry = env.TAPEID_L2_REGISTRY;
  if (env.TAPEID_REGISTRAR) l2.registrar = env.TAPEID_REGISTRAR;
  if (env.TAPEID_PACKAGE_CHECKOUT) l2.packageCheckout = env.TAPEID_PACKAGE_CHECKOUT;
  if (env.TAPEID_PACKAGE_MARKET) l2.packageMarket = env.TAPEID_PACKAGE_MARKET;
  // Lets `pnpm verify:local` and any local node stand in for Base without
  // editing config/chains.json.
  if (env.TAPEID_L2_CHAIN_ID) l2.chainId = Number(env.TAPEID_L2_CHAIN_ID);
  if (env.TAPEID_L2_NAME) l2.name = env.TAPEID_L2_NAME;
  if (env.TAPEID_RPC_URL) l2.rpcUrl = env.TAPEID_RPC_URL;
  if (env.TAPEID_L2_EXPLORER) l2.explorer = env.TAPEID_L2_EXPLORER;
  if (env.TAPEID_L1_RESOLVER) l1.durinL1Resolver = env.TAPEID_L1_RESOLVER;

  const xCampaign = config.limits.sponsorship.xCampaign
    ? {
        ...config.limits.sponsorship.xCampaign,
        ...(env.TAPEID_X_CAMPAIGN_ENABLED !== undefined
          ? { enabled: env.TAPEID_X_CAMPAIGN_ENABLED === 'true' }
          : {}),
        ...(env.TAPEID_X_CAMPAIGN_POST_URL
          ? { officialPostUrl: env.TAPEID_X_CAMPAIGN_POST_URL }
          : {}),
      }
    : undefined;
  const limits = xCampaign
    ? {
        ...config.limits,
        sponsorship: { ...config.limits.sponsorship, xCampaign },
      }
    : config.limits;

  // Pointing the network at a testnet should also bring that testnet's
  // addresses along. Without this, `TAPEID_L2_CHAIN_ID=84532` would talk to
  // Base Sepolia while still reading the (empty) mainnet address slots.
  if (l2.chainId === l2Testnet.chainId) {
    if (!l2.l2Registry) l2.l2Registry = l2Testnet.l2Registry;
    if (!l2.registrar) l2.registrar = l2Testnet.registrar;
    if (!l2.usdc) l2.usdc = l2Testnet.usdc;
    if (!l2.packageCheckout) l2.packageCheckout = l2Testnet.packageCheckout;
    if (!l2.packageMarket) l2.packageMarket = l2Testnet.packageMarket;
    if (!l2.explorer) l2.explorer = l2Testnet.explorer;
  }

  let pricing = config.pricing;
  if (pricing.purchase) {
    pricing = {
      ...pricing,
      purchase: {
        ...pricing.purchase,
        ...(env.TAPEID_PURCHASE_ENABLED !== undefined
          ? { enabled: env.TAPEID_PURCHASE_ENABLED === 'true' }
          : {}),
        ...(env.TAPEID_PURCHASE_TOKEN ? { token: env.TAPEID_PURCHASE_TOKEN } : {}),
        ...(env.TAPEID_PURCHASE_CURRENCY ? { currency: env.TAPEID_PURCHASE_CURRENCY } : {}),
        ...(env.TAPEID_PURCHASE_MODE
          ? { mode: env.TAPEID_PURCHASE_MODE as 'erc20' | 'native' }
          : {}),
        ...(env.TAPEID_PURCHASE_NATIVE_PRICE
          ? { nativePrice: env.TAPEID_PURCHASE_NATIVE_PRICE }
          : {}),
        ...(env.TAPEID_PURCHASE_TREASURY ? { treasury: env.TAPEID_PURCHASE_TREASURY } : {}),
        ...(env.TAPEID_PURCHASE_TOKEN_DECIMALS
          ? { tokenDecimals: Number(env.TAPEID_PURCHASE_TOKEN_DECIMALS) }
          : {}),
      },
    };
  }

  return { ...config, brand, pricing, limits, chains: { ...config.chains, l1, l2, l2Testnet, payments, tapeout } };
}

function assertShape(config: TapeidConfig): void {
  const require = (condition: unknown, message: string, details?: Record<string, unknown>) => {
    if (!condition) throw new TapeIDError('INVALID_CONFIG', message, details ?? {});
  };

  require(config.brand?.productName, 'config/brand.json: productName is required');
  require(config.brand?.rootName, 'config/brand.json: rootName is required');
  require(
    typeof config.brand.rootName === 'string' && /^[a-z0-9-]+(\.[a-z0-9-]+)*$/.test(config.brand.rootName),
    'config/brand.json: rootName must be a lowercase dotted name such as `tapeid.eth`',
    { rootName: config.brand?.rootName },
  );
  require(config.chains?.l2?.chainId, 'config/chains.json: l2.chainId is required');
  require(config.chains?.l1?.chainId, 'config/chains.json: l1.chainId is required');
  require(config.limits?.freeNamesPerWallet >= 0, 'config/limits.json: freeNamesPerWallet is required');
  require(config.limits?.maxLabelBytes > 0, 'config/limits.json: maxLabelBytes is required');
  require(config.pricing?.freeTier, 'config/pricing.json: freeTier is required');
  require(config.reserved?.categories, 'config/reserved-names.json: categories are required');
  const xCampaign = config.limits?.sponsorship?.xCampaign;
  if (xCampaign?.enabled) {
    require(
      parseXStatusUrl(xCampaign.officialPostUrl),
      'config/limits.json: an enabled X campaign requires a public officialPostUrl',
    );
    require(
      xCampaign.maxClaimsTotal > 0 && xCampaign.maxClaimsPerDay > 0,
      'config/limits.json: X campaign claim caps must be positive',
    );
  }

  const address = /^0x[0-9a-fA-F]{40}$/;
  const purchase = config.pricing?.purchase;
  if (purchase?.enabled) {
    require(
      address.test(purchase.token),
      'config/pricing.json: purchase.enabled requires purchase.token to be a contract address',
    );
    require(
      address.test(purchase.treasury),
      'config/pricing.json: purchase.enabled requires purchase.treasury to be an address',
    );
    require(
      Number.isInteger(purchase.tokenDecimals) && purchase.tokenDecimals >= 0 && purchase.tokenDecimals <= 18,
      'config/pricing.json: purchase.tokenDecimals must be an integer in 0..18',
    );
    require(
      purchase.quoteTtlMinutes > 0,
      'config/pricing.json: purchase.quoteTtlMinutes must be positive',
    );
    require(
      purchase.mode === undefined || purchase.mode === 'erc20' || purchase.mode === 'native',
      'config/pricing.json: purchase.mode must be "erc20" or "native"',
    );
    if (purchase.mode === 'native') {
      require(
        /^(0|[1-9]\d*)(\.\d+)?$/.test(purchase.nativePrice ?? '') &&
          Number(purchase.nativePrice) > 0,
        'config/pricing.json: native purchase requires a positive nativePrice',
      );
    }
  }

  for (const chain of config.chains.payments?.chains ?? []) {
    require(chain.chainId > 0, 'config/chains.json: payments.chains[].chainId is required');
    require(
      address.test(chain.token),
      `config/chains.json: payments chain ${chain.name}: token must be a contract address`,
    );
    require(
      Number.isInteger(chain.decimals) && chain.decimals >= 0 && chain.decimals <= 18,
      `config/chains.json: payments chain ${chain.name}: decimals must be an integer in 0..18`,
    );
    require(
      Number.isInteger(chain.scanChunkBlocks) && chain.scanChunkBlocks > 0,
      `config/chains.json: payments chain ${chain.name}: scanChunkBlocks must be a positive integer`,
    );
  }

  const tapeout = config.chains.tapeout;
  if (tapeout) {
    require(address.test(tapeout.factory), 'config/chains.json: tapeout.factory must be an address');
    for (const key of ['processor', 'transistors'] as const) {
      require(
        tapeout[key] === '' || address.test(tapeout[key]),
        `config/chains.json: tapeout.${key} must be an address or empty`,
      );
    }
  }

  const payments = config.payments;
  if (payments) {
    require(
      Array.isArray(payments.cumulativeBandsUsd) &&
        payments.cumulativeBandsUsd.every((band) => band > 0) &&
        payments.cumulativeBandsUsd.every((band, i) => i === 0 || band > payments.cumulativeBandsUsd[i - 1]),
      'config/payments.json: cumulativeBandsUsd must be an increasing list of positive amounts',
    );
    require(payments.minTransferUsd >= 0, 'config/payments.json: minTransferUsd must be >= 0');
    require(
      Number.isInteger(payments.perCounterpartyPerDayCap) && payments.perCounterpartyPerDayCap > 0,
      'config/payments.json: perCounterpartyPerDayCap must be a positive integer',
    );
    require(payments.maxProofs > 0, 'config/payments.json: maxProofs must be positive');
    require(payments.freshSeconds > 0, 'config/payments.json: freshSeconds must be positive');
    require(
      payments.counterpartyWhitelist.every((entry) => address.test(entry)),
      'config/payments.json: counterpartyWhitelist entries must be addresses',
    );
  }
}

function parseXStatusUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.hostname === 'x.com' || url.hostname === 'www.x.com' || url.hostname === 'twitter.com' || url.hostname === 'www.twitter.com') &&
      /^\/[A-Za-z0-9_]{1,15}\/status\/\d+\/?$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function loadConfig(options: LoadConfigOptions = {}): TapeidConfig {
  const env = options.env ?? process.env;
  const configDir = resolveConfigDir(options);

  const config: TapeidConfig = {
    configDir,
    brand: readJson<BrandConfig>(join(configDir, 'brand.json')),
    chains: readJson<ChainsConfig>(join(configDir, 'chains.json')),
    pricing: readJson<PricingConfig>(join(configDir, 'pricing.json')),
    limits: readJson<LimitsConfig>(join(configDir, 'limits.json')),
    reserved: readJson<ReservedConfig>(join(configDir, 'reserved-names.json')),
    invitations: readJson<InvitationsConfig>(join(configDir, 'invitations.json')),
    // Optional: payment-stamp rules. Absent file means the passport feature is off.
    payments: existsSync(join(configDir, 'payments.json'))
      ? readJson<PaymentsRulesConfig>(join(configDir, 'payments.json'))
      : undefined,
    allowedOrigins: [],
  };

  assertShape(config);
  return applyEnvOverrides({ ...config, allowedOrigins: resolveAllowedOrigins(config, env) }, env);
}

function resolveAllowedOrigins(
  config: TapeidConfig,
  env: Record<string, string | undefined>,
): string[] {
  if (env.TAPEID_ALLOWED_ORIGINS) {
    return env.TAPEID_ALLOWED_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean);
  }
  const origins = new Set<string>();
  try {
    origins.add(new URL(config.brand.siteUrl).origin);
  } catch {
    // A malformed siteUrl should not stop the API from booting.
  }
  if (config.chains.l2.explorer) {
    try {
      origins.add(new URL(config.chains.l2.explorer).origin);
    } catch {
      // ignore
    }
  }
  for (const dev of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost:3100']) {
    origins.add(dev);
  }
  return [...origins];
}
