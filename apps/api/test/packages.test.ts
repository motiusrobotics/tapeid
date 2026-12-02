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
  type AgentCard,
  type TapeidConfig,
} from '@tapeid/core';

import { createApp } from '../src/app.js';
import type { ChainReader, TapeidDeps } from '../src/deps.js';
import { createMemoryRepos } from '../src/repositories/memory.js';
import type { TapeoutReader } from '@tapeid/circuit';

const here = dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = resolve(here, '../../../config');
const OWNER = '0x1111111111111111111111111111111111111111' as Address;
const OTHER = '0x2222222222222222222222222222222222222222' as Address;
const PAYEE = '0x3333333333333333333333333333333333333333' as Address;
const PROCESSOR = '0x4444444444444444444444444444444444444444';

function config(): TapeidConfig {
  return loadConfig({ configDir: CONFIG_DIR, env: {} });
}

function checkoutConfig(): TapeidConfig {
  const base = config();
  return {
    ...base,
    chains: {
      ...base.chains,
      l2: {
        ...base.chains.l2,
        packageCheckout: '0x6666666666666666666666666666666666666666',
        packageMarket: '0x7777777777777777777777777777777777777777',
      },
      tapeout: {
        ...base.chains.tapeout!,
        processor: PROCESSOR,
        transistors: '0x8888888888888888888888888888888888888888',
      },
    },
    pricing: {
      ...base.pricing,
      purchase: {
        ...base.pricing.purchase!,
        enabled: true,
        mode: 'erc20',
        token: '0x9999999999999999999999999999999999999999',
        treasury: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      },
    },
  };
}

function tapeoutReader(): TapeoutReader {
  return {
    chainId: 56,
    async circuitBytes() {
      return '0x00';
    },
    async evalWords(_processor, _id, words) {
      return words.map(() => 0);
    },
    async ownerOf() {
      return OWNER;
    },
    async transistorsOf() {
      return '0x8888888888888888888888888888888888888888';
    },
    async prices() {
      return {
        transistors: '0x8888888888888888888888888888888888888888',
        mintPriceWei: 2n * 10n ** 14n,
        protocolFeeWei: 10n ** 14n,
        tapeoutFeeWei: 2n * 10n ** 14n,
      };
    },
    async nandBalance() {
      return 0n;
    },
    async circuitIdFromTx() {
      return 1n;
    },
  };
}

const card: AgentCard = {
  type: ERC8004_CARD_TYPE,
  name: 'atlas.tapeid.eth',
  description: 'package test',
  image: 'ipfs://image',
  services: [],
  x402Support: false,
  active: true,
  registrations: [],
  tapeid: {
    cardVersion: 4,
    circuits: [
      {
        role: 'payment',
        template: 'agent-spend',
        chainId: 56,
        processor: PROCESSOR,
        circuitId: '7',
        active: true,
      },
      {
        role: 'game',
        template: 'predation',
        chainId: 56,
        processor: PROCESSOR,
        circuitId: '8',
        active: true,
      },
    ],
    rules: {
      template: 'agent-spend',
      chainId: 56,
      processor: PROCESSOR,
      circuitId: '7',
      unitUsd: 10,
      dailyBudgetUsd: 100,
      payees: [PAYEE],
    },
  },
};

function fakeChain(overrides: Partial<ChainReader> = {}): ChainReader {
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
      return label === 'atlas' && key === CARD_TEXT_KEY ? cardDataUri(card) : null;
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
    ...overrides,
  } as ChainReader;
}

function build(overrides: Partial<TapeidDeps> = {}) {
  const cfg = config();
  const repos = createMemoryRepos();
  const deps: TapeidDeps = {
    config: cfg,
    reservedIndex: buildReservedIndex(cfg.reserved),
    chain: fakeChain(),
    ...repos,
    indexKind: 'memory',
    clock: () => new Date('2026-11-11T12:00:00.000Z'),
    ...overrides,
  };
  return { app: createApp(deps), deps };
}

describe('package templates', () => {
  it('offers circuit definitions with exact specs', async () => {
    const { app } = build();
    const response = await app.request('/v1/package-templates');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.templates.map((entry: { template: string }) => entry.template)).toContain('agent-spend');
    expect(body.data.templates.map((entry: { template: string }) => entry.template)).toEqual([
      'agent-spend',
    ]);
    expect(body.data.templates[0].gates).toBeGreaterThan(0);
  });
});

describe('package quotes', () => {
  it('reserves one label for one wallet and returns the complete price', async () => {
    const { app } = build();
    const response = await app.request('/v1/packages/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'bruce',
        owner: OWNER,
        templates: ['agent-spend'],
      }),
    });
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.data.label).toBe('bruce');
    expect(body.data.circuits).toHaveLength(1);
    expect(body.data.totalUsd).toBe(body.data.namePriceUsd + body.data.circuitsPriceUsd);
    expect(body.data.status).toBe('open');

    const conflict = await app.request('/v1/packages/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'bruce', owner: OTHER, templates: ['agent-spend'] }),
    });
    expect(conflict.status).toBe(409);
  });

  it('only lets the owner cancel a reservation', async () => {
    const { app } = build();
    const created = await app.request('/v1/packages/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ label: 'bruce', owner: OWNER, templates: ['agent-spend'] }),
    });
    const quote = (await created.json()).data;
    const wrong = await app.request(`/v1/packages/quotes/${quote.id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner: OTHER }),
    });
    expect(wrong.status).toBe(404);
    const cancelled = await app.request(`/v1/packages/quotes/${quote.id}/cancel`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner: OWNER }),
    });
    expect(cancelled.status).toBe(200);
    expect((await cancelled.json()).data.status).toBe('cancelled');
  });
});

describe('package reads and decisions', () => {
  it('returns every attached circuit from the signed card', async () => {
    const { app } = build();
    const response = await app.request('/v1/packages/atlas');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.package.version).toBe(4);
    expect(body.data.package.circuits.map((entry: { role: string }) => entry.role)).toEqual(['payment', 'game']);
  });

  it('allows a known payee and refuses an over-budget payment', async () => {
    const { app } = build();
    const request = (amountUsd: number, payee: string, humanApproved = false) =>
      app.request('/v1/packages/atlas/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: 'payment',
          payment: { amountUsd, spentTodayUsd: 0, payee, humanApproved },
        }),
      });

    const allowed = await request(30, PAYEE);
    expect(allowed.status).toBe(200);
    expect((await allowed.json()).data.decision).toBe('allow');

    const denied = await request(110, PAYEE);
    expect(denied.status).toBe(200);
    expect((await denied.json()).data.decision).toBe('deny');
  });

  it('turns a one-sentence budget change into a reviewable diff', async () => {
    const { app } = build();
    const response = await app.request('/v1/packages/atlas/interpret', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ instruction: '每天最多 200 美元，并允许 0x5555555555555555555555555555555555555555' }),
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.proposed.dailyBudgetUsd).toBe(200);
    expect(body.data.proposed.payees).toContain('0x5555555555555555555555555555555555555555');
    expect(body.data.requiresOwnerSignature).toBe(true);
  });
});

describe('atomic package checkout', () => {
  it('prepares a signed order and settles only the matching receipt', async () => {
    process.env.TAPEID_PACKAGE_QUOTE_KEY = `0x${'11'.repeat(32)}`;
    const cfg = checkoutConfig();
    const baseChain = fakeChain({
      async verifyPackagePurchase({ buyer }) {
        return {
          ok: true,
          node: `0x${'22'.repeat(32)}` as Hex,
          label: 'bruce',
          circuitIds: ['41'],
          blockNumber: 10,
        };
      },
    });
    const { app, deps } = build({
      config: cfg,
      chain: baseChain,
      tapeoutReader: tapeoutReader(),
    });
    const reserved = await app.request('/v1/packages/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'bruce',
        owner: OWNER,
        templates: ['agent-spend'],
      }),
    });
    const quote = (await reserved.json()).data;
    const now = Math.floor(new Date('2026-11-11T12:00:00.000Z').getTime() / 1000);
    const preparedResponse = await app.request(`/v1/packages/quotes/${quote.id}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner: OWNER, registerDeadline: now + 900 }),
    });
    expect(preparedResponse.status).toBe(200);
    const prepared = (await preparedResponse.json()).data;
    expect(prepared.quoteSignature).toMatch(/^0x[0-9a-f]+$/i);
    expect(prepared.circuits).toHaveLength(1);
    expect(prepared.paymentAmount).toBe('12000000000000000000');
    expect(prepared.value).toBe('200000000000000');
    expect(prepared.nandSource).toBe('tapeid-reserve');

    const settledResponse = await app.request(`/v1/packages/quotes/${quote.id}/settle`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner: OWNER, txHash: `0x${'33'.repeat(32)}` }),
    });
    expect(settledResponse.status).toBe(200);
    const settled = (await settledResponse.json()).data;
    expect(settled.circuitIds).toEqual(['41']);
    expect((await deps.packageQuotes!.findQuote(quote.id))?.status).toBe('settled');
    expect(await deps.names.findByNormalized('bruce')).not.toBeNull();
    delete process.env.TAPEID_PACKAGE_QUOTE_KEY;
  });

  it('quotes native checkout without an ERC-20 approval', async () => {
    process.env.TAPEID_PACKAGE_QUOTE_KEY = `0x${'11'.repeat(32)}`;
    const cfg = checkoutConfig();
    cfg.pricing.purchase = {
      ...cfg.pricing.purchase!,
      mode: 'native',
      nativePrice: '0.005',
      currency: 'BNB',
    };
    const { app } = build({
      config: cfg,
      chain: fakeChain(),
      tapeoutReader: tapeoutReader(),
    });
    const reserved = await app.request('/v1/packages/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        label: 'native',
        owner: OWNER,
        templates: ['agent-spend'],
      }),
    });
    const quote = (await reserved.json()).data;
    expect(quote.totalUsd).toBe(0.005);
    expect(quote.currency).toBe('BNB');
    expect(quote.paymentMode).toBe('native');

    const now = Math.floor(new Date('2026-11-11T12:00:00.000Z').getTime() / 1000);
    const preparedResponse = await app.request(`/v1/packages/quotes/${quote.id}/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ owner: OWNER, registerDeadline: now + 900 }),
    });
    expect(preparedResponse.status).toBe(200);
    const prepared = (await preparedResponse.json()).data;
    expect(prepared.paymentMode).toBe('native');
    expect(prepared.paymentToken).toBe('0x0000000000000000000000000000000000000000');
    expect(prepared.paymentAmount).toBe('5000000000000000');
    expect(prepared.value).toBe('5200000000000000');
    delete process.env.TAPEID_PACKAGE_QUOTE_KEY;
  });
});
