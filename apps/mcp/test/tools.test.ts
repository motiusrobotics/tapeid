import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ERC8004_CARD_TYPE, loadConfig, type TapeidConfig } from '@tapeid/core';

import {
  checkName,
  checkPassport,
  draftCard,
  getProfile,
  getStatus,
  preparePaymentAddress,
  render,
  requestName,
  submitPaymentAddress,
  submitRegistration,
  type TapeidApi,
  type ToolResult,
  prepareRulesCertificate,
  checkRules,
} from '../src/tools.js';

const here = dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = resolve(here, '../../../config');

// A synthetic registry address, the same way apps/api tests stand in for a
// local deployment: the prepare tools only need it to build a signature hash,
// so nothing here ever talks to a chain. Empty by default, because TapeID has
// no deployment.
const SYNTHETIC_REGISTRY = '0x9999999999999999999999999999999999999999';

function testConfig(env: Record<string, string> = {}): TapeidConfig {
  return loadConfig({ configDir: CONFIG_DIR, env });
}

const ok = (summary: ToolResult['summary'], data: Record<string, unknown>): ToolResult => ({
  summary,
  data,
  errors: [],
});

function fakeApi(overrides: Partial<TapeidApi> = {}): TapeidApi {
  return {
    async checkName(name) {
      return ok({ zh: `${name} 可以用。`, en: `${name} is available.` }, {
        label: name,
        available: true,
      });
    },
    async createRequest({ label, requestedFor }) {
      return ok({ zh: `${label} 准备好了。`, en: `${label} is prepared.` }, {
        requestId: 'req-1',
        label,
        confirmUrl: `https://tapeid.xyz/confirm/req-1?token=abc`,
        requestedFor,
      });
    },
    async getRequest(id) {
      return ok({ zh: '还在等主人确认。', en: 'Waiting for the owner.' }, {
        requestId: id,
        status: 'pending',
      });
    },
    async getProfile(name) {
      return ok({ zh: `${name} 属于某人。`, en: `${name} belongs to someone.` }, {
        name,
        owner: '0xabc',
        card: null,
        trackRecord: null,
      });
    },
    async claimName({ label, owner }) {
      return ok({ zh: `${label} 已经注册。`, en: `${label} is registered.` }, {
        label,
        fullName: `${label}.tape`,
        owner,
        node: `0x${'11'.repeat(32)}`,
        txHash: `0x${'22'.repeat(32)}`,
        tier: 'free',
        alreadyRegistered: false,
      });
    },
    async publishCard({ label, signer }) {
      return ok({ zh: '名片已发布。', en: 'The card is published.' }, {
        label,
        fullName: `${label}.tape`,
        txHash: `0x${'33'.repeat(32)}`,
        signer,
      });
    },
    async getRulesCircuit() {
      return { summary: { zh: '电路', en: 'circuit' }, data: { circuit: { gates: 45 } }, errors: [] };
    },
    async prepareRulesTransactions(wallet) {
      return { summary: { zh: '交易', en: 'txs' }, data: { wallet, transactions: [{ step: 'tapeout' }] }, errors: [] };
    },
    async checkRules(name) {
      return { summary: { zh: name, en: name }, data: { name }, errors: [] };
    },
    async checkPassport(name) {
      return ok({ zh: `${name} 的付款护照。`, en: `Payment passport for ${name}.` }, {
        name,
        bound: false,
        everBound: false,
        stats: null,
        proofs: [],
      });
    },
    async bindPaymentAddress({ label, address }) {
      return ok({ zh: '付款地址已绑定。', en: 'The payment address is bound.' }, {
        label,
        paymentAddress: address,
      });
    },
    ...overrides,
  };
}

const config = testConfig();

describe('check_name', () => {
  it('passes the name through and keeps the summary first', async () => {
    const result = await checkName(fakeApi(), { name: 'aguang' });
    expect(result.summary.zh).toContain('可以用');
    expect(result.data.available).toBe(true);
  });

  it('rejects an empty input without calling the API', async () => {
    let called = false;
    const api = fakeApi({
      async checkName(name) {
        called = true;
        return ok({ zh: '', en: '' }, { name });
      },
    });
    const result = await checkName(api, { name: '   ' });
    expect(called).toBe(false);
    expect(result.errors[0].code).toBe('BAD_INPUT');
  });
});

describe('request_name', () => {
  it('always tells the model to hand the link to the owner', async () => {
    const result = await requestName(
      fakeApi(),
      { name: 'aguang', ownerAddress: '0xabc', host: 'claude' },
      config,
    );

    expect(result.data.confirmUrl).toContain('/confirm/');
    expect(result.data.requiresOwnerConfirmation).toBe(true);
    expect(result.data.status).toBe('pending');
    // The instruction belongs in the summary the model reads; the URL belongs in
    // the structured data, so it is quoted from one place instead of two.
    // The instruction belongs in the summary the model reads (including where
    // the link is); the URL itself lives in the structured data, so it is quoted
    // from one place instead of two.
    expect(result.summary.zh).toContain('data.confirmUrl');
    expect(result.summary.zh).not.toContain(String(result.data.confirmUrl));
    expect(result.data.confirmUrl).toContain('/confirm/');
  });

  it('never claims the name was registered', async () => {
    const result = await requestName(
      fakeApi(),
      { name: 'aguang', ownerAddress: '0xabc' },
      config,
    );
    expect(JSON.stringify(result)).not.toMatch(/registered|已经注册好了/);
  });

  it('needs somewhere to send the link', async () => {
    const result = await requestName(fakeApi(), { name: 'aguang' }, config);
    expect(result.errors[0].code).toBe('BAD_INPUT');
    expect(result.summary.zh).toContain('邮箱或钱包地址');
  });

  it('surfaces API refusals instead of inventing a link', async () => {
    const api = fakeApi({
      async createRequest() {
        return {
          summary: { zh: '这个名字被保留。', en: 'This name is reserved.' },
          data: {},
          errors: [{ code: 'RESERVED_NAME', message: 'reserved' }],
        };
      },
    });
    const result = await requestName(api, { name: 'admin', ownerAddress: '0xabc' }, config);
    expect(result.errors[0].code).toBe('RESERVED_NAME');
    expect(result.data.confirmUrl).toBeUndefined();
  });

  it('fails loudly when the API returns a success shape without a link', async () => {
    const api = fakeApi({
      async createRequest({ label }) {
        return ok({ zh: `${label} 准备好了。`, en: `${label} is prepared.` }, { label });
      },
    });
    const result = await requestName(api, { name: 'aguang', ownerAddress: '0xabc' }, config);
    expect(result.errors[0].code).toBe('NO_CONFIRM_URL');
    expect(result.summary.zh).not.toContain('undefined');
  });
});

describe('submit_registration', () => {
  it('sends the owner to the site this deployment is actually on', async () => {
    // An agent with its own wallet finishes here, and the only human step left is
    // publishing the card — so this URL is the difference between the owner
    // landing on the product and landing on a domain that moved.
    const result = await submitRegistration(
      fakeApi(),
      { label: 'abcde', owner: '0xabc', deadline: 1, signature: '0xsig' },
      config,
    );

    expect(result.errors).toEqual([]);
    expect(result.data.nextStepEn).toContain(`${config.brand.siteUrl}/name/abcde`);
    // The regression this guards: a hardcoded predecessor domain. tapeid.xyz is
    // the configured siteUrl here, so the forbidden string is the old brand.
    expect(result.data.nextStepEn).not.toContain('musename.xyz');
    expect(result.data.nextStepEn).not.toContain('musepass');
  });
});

describe('get_status', () => {
  it('returns the request state', async () => {
    const result = await getStatus(fakeApi(), { requestId: 'req-1' });
    expect(result.data.status).toBe('pending');
  });

  it('requires an id', async () => {
    const result = await getStatus(fakeApi(), { requestId: '' });
    expect(result.errors[0].code).toBe('BAD_INPUT');
  });
});

describe('draft_card', () => {
  it('produces a validated, unpublished ERC-8004 draft', async () => {
    const result = await draftCard(
      {
        name: 'aguang',
        description: '婚礼与风光摄影',
        image: 'ipfs://bafy',
        services: [{ name: 'web', endpoint: 'https://aguang.tapeid.xyz' }],
        host: 'claude',
      },
      config,
    );

    expect(result.errors).toEqual([]);
    expect(result.data.draft).toBe(true);
    expect(result.data.published).toBe(false);
    expect(result.data.contentHash).toMatch(/^0x[0-9a-f]{64}$/);
    const card = result.data.card as Record<string, unknown>;
    expect(card.type).toBe(ERC8004_CARD_TYPE);
    expect(card.name).toBe('aguang.tape');
  });

  it('accepts a fully qualified name without doubling the suffix', async () => {
    const result = await draftCard(
      { name: 'aguang.tape', description: 'x', image: 'ipfs://a' },
      config,
    );
    expect((result.data.card as Record<string, unknown>).name).toBe('aguang.tape');
  });

  it('defaults to publishing only the name and address', async () => {
    const result = await draftCard(
      { name: 'aguang', description: 'x', image: 'ipfs://a', contact: 'a@b.com' },
      config,
    );
    const visibility = result.data.visibility as Record<string, string>;
    expect(visibility.name).toBe('public');
    expect(visibility.address).toBe('public');
    expect(visibility.contact).toBe('private');
    expect(visibility.services).toBe('private');
  });

  it('still refuses to guess a description', async () => {
    // The description is the one field only the owner (or their AI, from the
    // conversation) can supply. It is never invented.
    const result = await draftCard({ name: 'aguang', description: '' }, config);
    expect(result.data.draft).toBeUndefined();
    expect(result.errors.map((error) => error.code)).toContain('INVALID_CARD');
    expect(result.data.missingOrInvalid).toContain('description is required');
  });

  it('fills the required image instead of blocking the agent on it', async () => {
    // ERC-8004 requires an image. An agent that has nothing to put there should
    // get a publishable draft, not a chore list.
    const result = await draftCard({ name: 'aguang', description: 'Photographs weddings.' }, config);
    expect(result.data.draft).toBe(true);
    const card = result.data.card as { image: string };
    expect(card.image.startsWith('data:image/svg+xml;base64,')).toBe(true);
  });

  it('never marks a draft as published', async () => {
    const result = await draftCard(
      { name: 'aguang', description: 'x', image: 'ipfs://a' },
      config,
    );
    expect(JSON.stringify(result)).not.toContain('"published":true');
  });
});

describe('get_profile', () => {
  it('returns the owner and does not invent a card', async () => {
    const result = await getProfile(fakeApi(), { name: 'aguang' });
    expect(result.data.owner).toBe('0xabc');
    expect(result.data.card).toBeNull();
  });

  it('requires a name', async () => {
    const result = await getProfile(fakeApi(), { name: '' });
    expect(result.errors[0].code).toBe('BAD_INPUT');
  });
});

describe('payment passport', () => {
  it('check_passport passes the name through untouched', async () => {
    const result = await checkPassport(fakeApi(), { name: 'aguang' });
    expect(result.data.name).toBe('aguang');
    expect(result.data.bound).toBe(false);
  });

  it('check_passport requires a name', async () => {
    const result = await checkPassport(fakeApi(), { name: '  ' });
    expect(result.errors[0].code).toBe('BAD_INPUT');
  });

  it('prepare builds the tapeid.pay payload with the personal_sign instruction', () => {
    // The tool needs a registry address to bind the signature hash to, so the
    // test stands in for a local deployment with a synthetic one.
    const configured = testConfig({ TAPEID_L2_REGISTRY: SYNTHETIC_REGISTRY });
    const result = preparePaymentAddress(
      { name: 'aguang', address: '0x1111111111111111111111111111111111111111' },
      configured,
    );
    expect(result.errors).toEqual([]);
    expect(result.data.key).toBe('tapeid.pay');
    expect(result.data.fullName).toBe('aguang.tape');
    expect(result.data.payloadToSign).toMatch(/^0x[0-9a-f]{64}$/);
    expect(result.data.howToSign).toContain('personal_sign');
    expect(result.data.howToSign).toContain('not EIP-712');
    expect(result.data.submitWith).toBe('submit_payment_address');
  });

  it('prepare accepts an empty address as an unbind', () => {
    const configured = testConfig({ TAPEID_L2_REGISTRY: SYNTHETIC_REGISTRY });
    const result = preparePaymentAddress({ name: 'aguang', address: '' }, configured);
    expect(result.errors).toEqual([]);
    expect(result.data.address).toBe('');
  });

  it('prepare refuses an address that is not one', () => {
    const configured = testConfig({ TAPEID_L2_REGISTRY: SYNTHETIC_REGISTRY });
    const result = preparePaymentAddress({ name: 'aguang', address: 'not-an-address' }, configured);
    expect(result.errors[0].code).toBe('BAD_INPUT');
  });

  it('submit passes the binding to the API and points at check_passport', async () => {
    const result = await submitPaymentAddress(fakeApi(), {
      label: 'aguang',
      address: '0x1111111111111111111111111111111111111111',
      signer: '0xabc',
      signature: '0xsig',
      expiration: 123,
    });
    expect(result.errors).toEqual([]);
    expect(result.data.nextStep).toBe('passport');
    expect(result.data.nextStepEn).toContain('check_passport');
    expect(result.data.nextStepEn).toContain('not a credit score');
  });

  it('submit rejects a malformed address without calling the API', async () => {
    let called = false;
    const api = fakeApi({
      async bindPaymentAddress(input) {
        called = true;
        return ok({ zh: '', en: '' }, { input });
      },
    });
    const result = await submitPaymentAddress(api, {
      label: 'aguang',
      address: '0x123',
      signer: '0xabc',
      signature: '0xsig',
      expiration: 123,
    });
    expect(called).toBe(false);
    expect(result.errors[0].code).toBe('BAD_INPUT');
  });
});

describe('render', () => {
  it('puts the plain sentence before the JSON', () => {
    const output = render(
      ok({ zh: '可以用。', en: 'Available.' }, { available: true }),
    );
    expect(output.indexOf('可以用。')).toBeLessThan(output.indexOf('```json'));
    expect(output).toContain('"available": true');
  });

  it('lists errors before the data', () => {
    const output = render({
      summary: { zh: '不行。', en: 'No.' },
      data: {},
      errors: [{ code: 'RESERVED_NAME', message: 'reserved' }],
    });
    expect(output).toContain('RESERVED_NAME');
    expect(output.indexOf('RESERVED_NAME')).toBeLessThan(output.indexOf('```json'));
  });
});

describe('rule certificates', () => {
  const PROCESSOR = '0x6ac12d578e29d340f178e18eb2c297c7915e011c';
  const withProcessor: TapeidConfig = {
    ...config,
    chains: { ...config.chains, tapeout: { ...config.chains.tapeout!, processor: PROCESSOR } },
  };
  const wallet = '0x3f665386b41fa15c5cccee983050a236e6a10108';

  it('refuses while no TapeID processor exists', async () => {
    const result = await prepareRulesCertificate(fakeApi(), { name: 'atlas', wallet, dailyBudgetUsd: 100 }, config);
    expect(result.errors[0]?.code).toBe('NOT_ENABLED');
  });

  it('checks the terms before preparing anything', async () => {
    const result = await prepareRulesCertificate(fakeApi(), { name: 'atlas', wallet, dailyBudgetUsd: 500 }, withProcessor);
    expect(result.errors[0]?.code).toBe('BAD_INPUT');
    expect(result.errors[0]?.message).toContain('at most 140');
  });

  it('returns the unsigned transactions and the card value to publish', async () => {
    const result = await prepareRulesCertificate(
      fakeApi(),
      { name: 'atlas.tape', wallet, dailyBudgetUsd: 100, payees: ['0x1111111111111111111111111111111111111111'] },
      withProcessor,
    );
    expect(result.errors).toEqual([]);
    expect(result.data.transactions).toBeDefined();
    expect(result.data.cardRules).toMatchObject({ template: 'agent-spend', processor: PROCESSOR, unitUsd: 10, dailyBudgetUsd: 100 });
    expect(result.summary.en).toContain('atlas.tape');
  });

  it('asks for a name before reading a record', async () => {
    expect((await checkRules(fakeApi(), { name: ' ' })).errors[0]?.code).toBe('BAD_INPUT');
    expect((await checkRules(fakeApi(), { name: 'Atlas' })).data.name).toBe('atlas');
  });
});
