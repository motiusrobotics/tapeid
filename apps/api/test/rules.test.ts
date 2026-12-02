import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Address, Hex } from 'viem';
import {
  CARD_TEXT_KEY,
  ERC8004_CARD_TYPE,
  buildReservedIndex,
  cardDataUri,
  loadConfig,
  validateRulesCertificate,
  type AgentCard,
  type TapeidConfig,
} from '@tapeid/core';
import { evalWord, spendCircuit, type TapeoutReader } from '@tapeid/circuit';

import { createApp } from '../src/app.js';
import type { ChainReader, PaymentBinding, TapeidDeps } from '../src/deps.js';
import type { PassportIndexer } from '../src/passport/indexer.js';
import { createMemoryRepos } from '../src/repositories/memory.js';

const here = dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = resolve(here, '../../../config');

const OWNER = '0x3f665386b41fa15c5cccee983050a236e6a10108' as Address;
const PAY_FROM = '0x4444444444444444444444444444444444444444' as Address;
const PAYEE = '0x1111111111111111111111111111111111111111' as Address;
const STRANGER = '0x2222222222222222222222222222222222222222' as Address;
const PROCESSOR = '0x6ac12d578e29d340f178e18eb2c297c7915e011c';
const TRANSISTORS = '0x09fd3719f7de0e6fb399279fcc890b205895b942' as Address;
const USDT = '0x55d398326f99059fF775485246999027B3197955';
const DAY = Date.UTC(2026, 9, 27) / 1000;

function testConfig(): TapeidConfig {
  const config = loadConfig({ configDir: CONFIG_DIR, env: {} });
  return {
    ...config,
    payments: { ...config.payments!, enabled: true },
    chains: { ...config.chains, tapeout: { ...config.chains.tapeout!, processor: PROCESSOR } },
  };
}

function fakeReader(nandHeld = 0n): TapeoutReader {
  const c = spendCircuit();
  return {
    chainId: 56,
    async circuitBytes() {
      return c.bytes;
    },
    async evalWords(_p, _id, words) {
      return words.map((w) => evalWord(c.netlist, w));
    },
    async ownerOf() {
      return OWNER;
    },
    async transistorsOf() {
      return TRANSISTORS;
    },
    async prices() {
      return { transistors: TRANSISTORS, mintPriceWei: 2n * 10n ** 14n, protocolFeeWei: 10n ** 14n, tapeoutFeeWei: 2n * 10n ** 14n };
    },
    async nandBalance() {
      return nandHeld;
    },
    async circuitIdFromTx() {
      return 7n;
    },
  };
}

function fakeChain(card: AgentCard | null): ChainReader {
  return {
    async listNames() {
      return [];
    },
    async isLabelAvailable(label) {
      return label !== 'atlas';
    },
    async getOwner(label) {
      return label === 'atlas' ? OWNER : null;
    },
    async readText(label, key) {
      return label === 'atlas' && key === CARD_TEXT_KEY && card ? cardDataUri(card) : null;
    },
    async writeText() {
      throw new Error('not used');
    },
    async register() {
      throw new Error('not used');
    },
    async verifyPayment() {
      throw new Error('not used');
    },
  } as ChainReader;
}

const binding: PaymentBinding = {
  id: 1,
  normalized: 'atlas',
  label: 'atlas',
  paymentAddress: PAY_FROM,
  ownerAddress: OWNER,
  txHash: null,
  boundAt: new Date(DAY * 1000),
  unboundAt: null,
  active: true,
};

function indexer(bound: boolean): PassportIndexer {
  return {
    async getPassport() {
      return { binding: bound ? binding : null, latest: null, aggregate: null, stale: false, scannedAt: null };
    },
    async sweepAll() {},
  };
}

const certificate = validateRulesCertificate({
  template: 'agent-spend',
  chainId: 56,
  processor: PROCESSOR,
  circuitId: '7',
  unitUsd: 10,
  dailyBudgetUsd: 100,
  payees: [PAYEE],
}).certificate!;

const card: AgentCard = {
  type: ERC8004_CARD_TYPE,
  name: 'atlas.tapeid.eth',
  description: 'test agent',
  image: 'ipfs://bafyimage',
  services: [],
  x402Support: false,
  active: true,
  registrations: [],
  tapeid: { rules: certificate },
};

async function build(options: { card?: AgentCard | null; bound?: boolean; reader?: TapeoutReader | undefined } = {}) {
  const config = testConfig();
  const repos = createMemoryRepos();
  const usdt = (usd: number) => (BigInt(Math.round(usd * 100)) * 10n ** 16n).toString();
  const transfers = [
    { to: PAYEE, usd: 30, at: DAY + 60 },
    { to: STRANGER, usd: 20, at: DAY + 120 },
    { to: PAYEE, usd: 40, at: DAY + 180 },
    { to: PAYEE, usd: 20, at: DAY + 240 },
  ];
  await repos.paymentTransfers.insertMany(
    1,
    transfers.map((t, i) => ({
      chainId: 56,
      txHash: `0x${(i + 1).toString(16).padStart(64, '0')}` as Hex,
      logIndex: 0,
      from: PAY_FROM,
      to: t.to,
      token: USDT as Address,
      valueBaseUnits: usdt(t.usd),
      blockNumber: 100 + i,
      timestamp: t.at,
    })),
  );
  const deps: TapeidDeps = {
    config,
    reservedIndex: buildReservedIndex(config.reserved),
    chain: fakeChain(options.card === undefined ? card : options.card),
    ...repos,
    passportIndexer: indexer(options.bound ?? true),
    tapeoutReader: 'reader' in options ? options.reader : fakeReader(),
    indexKind: 'memory',
    clock: () => new Date((DAY + 3600) * 1000),
  };
  return createApp(deps);
}

describe('GET /v1/rules', () => {
  it('describes the spending-guard circuit and the processor it is taped out on', async () => {
    const app = await build();
    const body = await (await app.request('/v1/rules')).json();
    expect(body.data.circuit.gates).toBe(spendCircuit().stats.gates);
    expect(body.data.circuit.bytes).toBe(spendCircuit().bytes);
    expect(body.data.tapeout).toMatchObject({ chainId: 56, processor: PROCESSOR, ready: true });
    expect(body.data.tapeout.prices.mintPriceWei).toBe('200000000000000');
  });
});

describe('POST /v1/rules/transactions', () => {
  it('buys only the NAND the wallet is missing, then tapes out', async () => {
    const app = await build({ reader: fakeReader(5n) });
    const response = await app.request('/v1/rules/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wallet: OWNER }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    const gates = spendCircuit().stats.gates;
    expect(body.data.transactions.map((tx: { step: string }) => tx.step)).toEqual(['buy-nand', 'tapeout']);
    const mintValue = BigInt(gates - 5) * 2n * 10n ** 14n + 10n ** 14n;
    expect(body.data.transactions[0].value).toBe(mintValue.toString());
    expect(body.data.totalValueWei).toBe((mintValue + 2n * 10n ** 14n).toString());
  });

  it('says certificates are not open when no processor is configured', async () => {
    const app = await build({ reader: undefined });
    const response = await app.request('/v1/rules/transactions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ wallet: OWNER }),
    });
    expect(response.status).toBe(503);
  });
});

describe('GET /v1/rules/:name', () => {
  it('checks the certificate on chain and judges the bound wallet’s transfers', async () => {
    const app = await build();
    const response = await app.request('/v1/rules/atlas.tapeid.eth');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.certificate).toMatchObject({ circuitId: '7', dailyBudgetUsd: 100 });
    expect(body.data.check).toMatchObject({ ok: true, bytesMatch: true, ownerMatches: true });
    expect(body.data.record.summary).toMatchObject({ total: 4, ok: 2, ask: 1, over: 1 });
    // Newest first.
    expect(body.data.record.entries[0].answer.verdict).toBe('over');
    expect(body.data.record.entries[0].explorerUrl).toContain('bscscan.com/tx/');
    expect(body.meta.verified).toBe(true);
    expect(body.summary.zh).toContain('超额 1');
  });

  it('answers without a record when no payment address is bound', async () => {
    const app = await build({ bound: false });
    const body = await (await app.request('/v1/rules/atlas')).json();
    expect(body.data.bound).toBe(false);
    expect(body.data.record).toBeNull();
  });

  it('says so when the name has no certificate', async () => {
    const app = await build({ card: { ...card, tapeid: {} } });
    const body = await (await app.request('/v1/rules/atlas')).json();
    expect(body.data.certificate).toBeNull();
    expect(body.summary.en).toContain('no rule certificate');
  });

  it('404s an unregistered name', async () => {
    const app = await build();
    expect((await app.request('/v1/rules/nobody')).status).toBe(404);
  });
});
