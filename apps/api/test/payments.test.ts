import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Address, Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  PAY_TEXT_KEY,
  buildReservedIndex,
  cardTextSignaturePayload,
  loadConfig,
  namehash,
  type TapeidConfig,
} from '@tapeid/core';

import { createApp } from '../src/app.js';
import type { ChainReader, TapeidDeps, PaymentChainScanner, StoredPaymentTransfer } from '../src/deps.js';
import { createMemoryRepos } from '../src/repositories/memory.js';

const here = dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = resolve(here, '../../../config');

const REGISTRAR = '0x9999999999999999999999999999999999999999' as Address;
const L2_REGISTRY = '0x8888888888888888888888888888888888888888' as Address;
// Public anvil keys. Test only.
const OWNER_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d';
const PAYEE_KEY = '0x8b3a350d524492dcc27b6d5f7f9a71a79a6e1ec7b3f28c2b1c2b3f5e5c9e3d33';

const ownerAccount = privateKeyToAccount(OWNER_KEY);
const payeeAccount = privateKeyToAccount(PAYEE_KEY);

const USDG = '0x5fc5360d0400a0fd4f2af552add042d716f1d168';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';

const FIXED_NOW = new Date('2026-10-02T00:00:00.000Z');
const futureSeconds = Math.floor(FIXED_NOW.getTime() / 1000) + 600;

function testConfig(overrides: Partial<TapeidConfig['payments']> = {}): TapeidConfig {
  const config = loadConfig({
    configDir: CONFIG_DIR,
    env: { TAPEID_REGISTRAR: REGISTRAR, TAPEID_L2_REGISTRY: L2_REGISTRY },
  });
  // config/chains.json and config/payments.json ship the payment-stamp feature
  // off: TapeID has no scanning chains and no deployment. These tests exercise
  // the passport's own logic against a fake scanner, so the config turns the
  // feature on with a synthetic local chain — the same way the registrar
  // addresses above stand in for a deployment.
  return {
    ...config,
    payments: { ...config.payments!, enabled: true, ...overrides },
    chains: {
      ...config.chains,
      payments: {
        chains: [
          {
            name: 'local',
            chainId: 4663,
            rpcEnv: 'ROBINHOOD_RPC_URL',
            rpcDefault: 'https://example.invalid',
            token: USDG,
            tokenSymbol: 'USDG',
            decimals: 6,
            usdPerToken: 1,
            explorer: 'https://local-explorer.example.invalid',
            scanChunkBlocks: 10_000,
          },
          {
            name: 'base',
            chainId: 8453,
            rpcEnv: 'BASE_RPC_URL',
            rpcDefault: 'https://example.invalid',
            token: USDC,
            tokenSymbol: 'USDC',
            decimals: 6,
            usdPerToken: 1,
            explorer: 'https://base-explorer.example.invalid',
            scanChunkBlocks: 10_000,
          },
        ],
      },
    },
  };
}

interface FakePaymentChain extends ChainReader {
  /** Written text records: `${label}:${key}` → value. */
  textRecords: Map<string, string>;
  taken: Set<string>;
  registrations: Array<{ label: string; owner: Address }>;
}

function fakeChain(): FakePaymentChain {
  const chain: FakePaymentChain = {
    textRecords: new Map(),
    taken: new Set(['payername', 'payeename']),
    registrations: [
      { label: 'payername', owner: ownerAccount.address },
      { label: 'payeename', owner: payeeAccount.address },
    ],
    failNext: false,
    async listNames() {
      return chain.registrations.map((entry, index) => ({
        ...entry,
        blockNumber: index + 1,
        txHash: `0x${'ab'.repeat(32)}` as Hex,
      }));
    },
    async isLabelAvailable(label) {
      return !chain.taken.has(label);
    },
    async getOwner(label) {
      return chain.taken.has(label) ? ownerAccount.address : null;
    },
    async readText(label, key) {
      return chain.textRecords.get(`${label}:${key}`) ?? null;
    },
    async writeText(input) {
      chain.textRecords.set(`${input.label}:${input.key}`, input.value);
      return { txHash: `0x${'fe'.repeat(32)}` as Hex };
    },
    async register() {
      throw new Error('not used in these tests');
    },
    async verifyPayment() {
      throw new Error('not used in these tests');
    },
  };
  return chain;
}

interface FakeScanner extends PaymentChainScanner {
  /** Seeded logs per (chainId, lowercase from-address). */
  logs: Map<string, Array<Omit<StoredPaymentTransfer, 'from'>>>;
  scanCalls: number;
  head: number;
  failNextScan: boolean;
}

function fakeScanner(config: TapeidConfig): FakeScanner {
  const scanner: FakeScanner = {
    logs: new Map(),
    scanCalls: 0,
    head: 5000,
    failNextScan: false,
    async headBlock() {
      return scanner.head;
    },
    async scanRange(input) {
      scanner.scanCalls += 1;
      if (scanner.failNextScan) throw new Error('rpc exploded');
      return scanner.logs.get(`${input.chainId}:${input.fromAddress.toLowerCase()}`) ?? [];
    },
  };
  void config;
  return scanner;
}

function seedTransfer(
  scanner: FakeScanner,
  overrides: Partial<Omit<StoredPaymentTransfer, 'from'>> & { from?: Address },
) {
  const chainId = overrides.chainId ?? 4663;
  const from = (overrides.from ?? ownerAccount.address).toLowerCase();
  const key = `${chainId}:${from}`;
  const list = scanner.logs.get(key) ?? [];
  list.push({
    chainId,
    txHash: overrides.txHash ?? (`0x${(list.length + 1).toString(16).padStart(64, '0')}` as Hex),
    logIndex: overrides.logIndex ?? 0,
    to: overrides.to ?? payeeAccount.address,
    token: overrides.token ?? (USDG as Address),
    valueBaseUnits: overrides.valueBaseUnits ?? '1000000',
    blockNumber: overrides.blockNumber ?? 100,
    timestamp: overrides.timestamp ?? Math.floor(FIXED_NOW.getTime() / 1000) - 3600,
  });
  scanner.logs.set(key, list);
}

function buildApp(overrides: Partial<TapeidDeps> = {}, config = testConfig()) {
  const repos = createMemoryRepos();
  const chain = fakeChain();
  const scanner = fakeScanner(config);
  // Seed the name index the way the reconciliation job would.
  void repos.names.insert({
    label: 'payername',
    fullName: 'payername.tapeid.eth',
    normalized: 'payername',
    ownerAddress: ownerAccount.address,
    tier: 'free',
    status: 'active',
    registeredVia: 'web',
    agentHost: null,
    txHash: `0x${'aa'.repeat(32)}` as Hex,
  });
  void repos.names.insert({
    label: 'payeename',
    fullName: 'payeename.tapeid.eth',
    normalized: 'payeename',
    ownerAddress: payeeAccount.address,
    tier: 'free',
    status: 'active',
    registeredVia: 'web',
    agentHost: null,
    txHash: `0x${'bb'.repeat(32)}` as Hex,
  });
  const deps: TapeidDeps = {
    config,
    reservedIndex: buildReservedIndex(config.reserved),
    chain,
    names: repos.names,
    requests: repos.requests,
    cards: repos.cards,
    sponsorship: repos.sponsorship,
    invitationClaims: repos.invitationClaims,
    purchases: repos.purchases,
    certificationIntents: repos.certificationIntents,
    paymentBindings: repos.paymentBindings,
    paymentScans: repos.paymentScans,
    paymentTransfers: repos.paymentTransfers,
    paymentScanner: scanner,
    indexKind: 'memory',
    clock: () => FIXED_NOW,
    ...overrides,
  };
  return { app: createApp(deps), deps, chain, scanner, repos };
}

async function signBind(
  label: string,
  value: string,
  config: TapeidConfig,
  expiration = futureSeconds,
  account = ownerAccount,
) {
  const payload = cardTextSignaturePayload({
    registry: L2_REGISTRY,
    node: namehash(`${label}.${config.brand.rootName}`),
    key: PAY_TEXT_KEY,
    value,
    expiration: BigInt(expiration),
  });
  const signature = await account.signMessage({ message: { raw: payload } });
  return signature;
}

async function bind(
  app: ReturnType<typeof createApp>,
  label: string,
  value: string,
  config: TapeidConfig,
  overrides: Record<string, unknown> = {},
) {
  const signature = await signBind(label, value, config);
  return app.request(`/v1/names/${label}/payment-address`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      address: value,
      signer: ownerAccount.address,
      signature,
      expiration: futureSeconds,
      ...overrides,
    }),
  });
}

describe('PUT /v1/names/:name/payment-address', () => {
  it('binds an owner-signed address and pins the scan cursor at head', async () => {
    const config = testConfig();
    const { app, chain, deps } = buildApp({}, config);
    const response = await bind(app, 'payername', payeeAccount.address, config);
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.paymentAddress.toLowerCase()).toBe(payeeAccount.address.toLowerCase());
    expect(chain.textRecords.get(`payername:${PAY_TEXT_KEY}`).toLowerCase()).toBe(
      payeeAccount.address.toLowerCase(),
    );
    // Cursor pinned at head for every configured chain.
    const binding = await deps.paymentBindings.findActiveByNormalized('payername');
    expect(binding).not.toBeNull();
    for (const paymentChain of config.chains.payments!.chains) {
      const scan = await deps.paymentScans.get(binding!.id, paymentChain.chainId);
      expect(scan?.fromBlock).toBe(5000);
    }
  });

  it('rejects a signer who does not own the name', async () => {
    const config = testConfig();
    const { app } = buildApp({}, config);
    const stranger = privateKeyToAccount('0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6');
    const signature = await signBind('payername', payeeAccount.address, config, futureSeconds, stranger);
    const response = await app.request('/v1/names/payername/payment-address', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: payeeAccount.address,
        signer: stranger.address,
        signature,
        expiration: futureSeconds,
      }),
    });
    expect(response.status).toBe(403);
  });

  it('rejects an address that is not an address', async () => {
    const config = testConfig();
    const { app } = buildApp({}, config);
    const response = await bind(app, 'payername', 'not-an-address', config);
    expect(response.status).toBe(400);
  });

  it('rejects a signature over different bytes', async () => {
    const config = testConfig();
    const { app } = buildApp({}, config);
    // Sign for payee but submit for another address.
    const signature = await signBind('payername', payeeAccount.address, config);
    const response = await app.request('/v1/names/payername/payment-address', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: '0x1111111111111111111111111111111111111111',
        signer: ownerAccount.address,
        signature,
        expiration: futureSeconds,
      }),
    });
    expect(response.status).toBe(401);
  });

  it('unbinds with an empty address and the passport remembers it was bound', async () => {
    const config = testConfig();
    const { app } = buildApp({}, config);
    await bind(app, 'payername', payeeAccount.address, config);
    const response = await bind(app, 'payername', '', config);
    expect(response.status).toBe(200);
    const passport = await (await app.request('/v1/passport/payername')).json();
    expect(passport.data.bound).toBe(false);
    expect(passport.data.everBound).toBe(true);
  });

  it('rate limits binds per wallet', async () => {
    const config = testConfig();
    const { app } = buildApp({}, config);
    const first = await bind(app, 'payername', payeeAccount.address, config);
    expect(first.status).toBe(201);
    // Re-binds count against the same wallet bucket (limit 3 per hour).
    await bind(app, 'payername', '0x1111111111111111111111111111111111111111', config);
    await bind(app, 'payername', '0x2222222222222222222222222222222222222222', config);
    const fourth = await bind(app, 'payername', '0x3333333333333333333333333333333333333333', config);
    expect(fourth.status).toBe(429);
  });
});

describe('GET /v1/passport/:name', () => {
  it('answers 200 with bound:false for a name that never bound', async () => {
    const { app } = buildApp();
    const response = await app.request('/v1/passport/payername');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.bound).toBe(false);
    expect(body.data.everBound).toBe(false);
    expect(body.data.stats).toBeNull();
  });

  it('aggregates seeded transfers into stats and proofs', async () => {
    const config = testConfig();
    const { app, scanner } = buildApp({}, config);
    await bind(app, 'payername', ownerAccount.address, config);
    // The cursor is pinned at bind-time head, so payments count only after it:
    // advance the fake chain head and seed transfers in the new window.
    scanner.head = 6000;
    // Two qualifying transfers to a name-holding payee, one to a nobody.
    seedTransfer(scanner, { valueBaseUnits: '2000000', timestamp: 1_000, blockNumber: 5100 });
    seedTransfer(scanner, {
      valueBaseUnits: '3000000',
      timestamp: 86_400 + 1_000,
      blockNumber: 5200,
      to: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee',
    });
    seedTransfer(scanner, {
      chainId: 8453,
      token: USDC as Address,
      valueBaseUnits: '500000',
      timestamp: 86_400 + 2_000,
      blockNumber: 5300,
    });
    const response = await app.request('/v1/passport/payername');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.bound).toBe(true);
    expect(body.data.stats.count).toBe(2);
    expect(body.data.stats.counterparties).toBe(1);
    expect(body.data.stats.totalUsd).toBe(2.5);
    expect(body.data.stats.chains).toEqual([4663, 8453]);
    expect(body.data.proofs).toHaveLength(2);
    expect(body.data.proofs[0].explorerUrl).toContain('/tx/');
    // The published rules ride along.
    expect(body.data.rules.minTransferUsd).toBe(0.01);
  });

  it('does not rescan within the freshness window', async () => {
    const config = testConfig();
    const { app, scanner } = buildApp({}, config);
    await bind(app, 'payername', ownerAccount.address, config);
    scanner.head = 6000;
    seedTransfer(scanner, { valueBaseUnits: '1000000', blockNumber: 5100 });
    await app.request('/v1/passport/payername');
    const callsAfterFirst = scanner.scanCalls;
    const second = await app.request('/v1/passport/payername');
    expect(second.status).toBe(200);
    expect(scanner.scanCalls).toBe(callsAfterFirst);
  });

  it('serves the last good aggregate as stale when a scan fails', async () => {
    const config = testConfig({ freshSeconds: 0 });
    const { app, scanner } = buildApp({}, config);
    await bind(app, 'payername', ownerAccount.address, config);
    scanner.head = 6000;
    seedTransfer(scanner, { valueBaseUnits: '1000000', blockNumber: 5100 });
    const first = await (await app.request('/v1/passport/payername')).json();
    expect(first.data.stats.count).toBe(1);
    expect(first.data.stale).toBe(false);

    scanner.failNextScan = true;
    // A new block range makes the refresh actually call the (now failing) scan.
    scanner.head = 7000;
    const second = await (await app.request('/v1/passport/payername')).json();
    expect(second.data.stale).toBe(true);
    // The stats survive the RPC failure.
    expect(second.data.stats.count).toBe(1);
  });

  it('includes the summary on the name detail page', async () => {
    const config = testConfig();
    const { app, scanner } = buildApp({}, config);
    await bind(app, 'payername', ownerAccount.address, config);
    scanner.head = 6000;
    seedTransfer(scanner, { valueBaseUnits: '1000000', blockNumber: 5100 });
    const detail = await (await app.request('/v1/names/payername')).json();
    expect(detail.data.passport).toEqual({
      bound: true,
      count: 1,
      band: 0,
      paymentAddress: ownerAccount.address.toLowerCase(),
    });
  });
});
