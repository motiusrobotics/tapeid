import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Address, Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  REGISTER_TYPES,
  buildEip712Domain,
  buildReservedIndex,
  loadConfig,
  registerMessage,
  type TapeidConfig,
} from '@tapeid/core';
import { evalWord, spendCircuit, type TapeoutReader } from '@tapeid/circuit';

import { createApp } from '../src/app.js';
import type { ChainReader, TapeidDeps } from '../src/deps.js';
import { createMemoryRepos } from '../src/repositories/memory.js';

const here = dirname(fileURLToPath(import.meta.url));
const CONFIG_DIR = resolve(here, '../../../config');
const REGISTRAR = '0x9999999999999999999999999999999999999999' as Address;
const L2_REGISTRY = '0x8888888888888888888888888888888888888888' as Address;
const PROCESSOR = '0x6ac12d578e29d340f178e18eb2c297c7915e011c';
// Public anvil key. Test only.
const owner = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d');
const STRANGER = '0x2222222222222222222222222222222222222222' as Address;
const NOW = new Date('2026-10-27T00:00:00.000Z');
const deadline = Math.floor(NOW.getTime() / 1000) + 600;

function config(cap = 1000): TapeidConfig {
  const base = loadConfig({ configDir: CONFIG_DIR, env: { TAPEID_REGISTRAR: REGISTRAR, TAPEID_L2_REGISTRY: L2_REGISTRY } });
  return {
    ...base,
    pricing: { ...base.pricing, certificateBonus: { enabled: true, units: 4, cap, label: 'Genesis' } },
    chains: { ...base.chains, tapeout: { ...base.chains.tapeout!, processor: PROCESSOR } },
    limits: {
      ...base.limits,
      sponsorship: { ...base.limits.sponsorship, perWalletPerDay: 5, perWalletLifetime: 5, platformPerDay: 500, platformTotalCapUsd: 200 },
    },
  };
}

/** Circuits 7 and 8 are spending-guard certificates held by `owner`; 9 belongs to a stranger; 10 is some other circuit. */
function reader(): TapeoutReader {
  const c = spendCircuit();
  return {
    chainId: 56,
    async circuitBytes(_p, id) {
      return String(id) === '10' ? ('0x00000000000000' as Hex) : c.bytes;
    },
    async evalWords(_p, _id, words) {
      return words.map((w) => evalWord(c.netlist, w));
    },
    async ownerOf(_p, id) {
      return String(id) === '9' ? STRANGER : owner.address;
    },
    async transistorsOf() {
      return STRANGER;
    },
    async prices() {
      return { transistors: STRANGER, mintPriceWei: 0n, protocolFeeWei: 0n, tapeoutFeeWei: 0n };
    },
    async nandBalance() {
      return 0n;
    },
    async circuitIdFromTx() {
      return null;
    },
  };
}

function chain(): ChainReader & { registrations: string[] } {
  const taken = new Set<string>();
  const registrations: string[] = [];
  return {
    registrations,
    async listNames() {
      return [];
    },
    async isLabelAvailable(label) {
      return !taken.has(label);
    },
    async getOwner(label) {
      return taken.has(label) ? owner.address : null;
    },
    async readText() {
      return null;
    },
    async writeText() {
      throw new Error('not used');
    },
    async register({ label }) {
      taken.add(label);
      registrations.push(label);
      return { txHash: `0x${'ab'.repeat(32)}` as Hex, node: `0x${'cd'.repeat(32)}` as Hex };
    },
    async verifyPayment() {
      throw new Error('not used');
    },
  } as ChainReader & { registrations: string[] };
}

function build(cfg = config()) {
  const repos = createMemoryRepos();
  const fake = chain();
  const deps: TapeidDeps = {
    config: cfg,
    reservedIndex: buildReservedIndex(cfg.reserved),
    chain: fake,
    ...repos,
    tapeoutReader: reader(),
    indexKind: 'memory',
    clock: () => NOW,
  };
  return { app: createApp(deps), chain: fake, repos };
}

async function claim(app: ReturnType<typeof createApp>, cfg: TapeidConfig, label: string, certificateCircuitId?: string) {
  const domain = buildEip712Domain({ productName: cfg.brand.productName, chainId: cfg.chains.l2.chainId, verifyingContract: REGISTRAR });
  const signature = await owner.signTypedData({
    domain,
    types: REGISTER_TYPES,
    primaryType: 'Register',
    message: registerMessage({ label, owner: owner.address, deadline: BigInt(deadline) }),
  });
  const response = await app.request('/v1/names/claim', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ label, owner: owner.address, deadline, signature, ...(certificateCircuitId ? { certificateCircuitId } : {}) }),
  });
  return { status: response.status, body: await response.json() };
}

describe('Genesis offer: a rule certificate is worth one four-character name', () => {
  it('refuses a four-character name without a certificate', async () => {
    const cfg = config();
    const { app } = build(cfg);
    expect((await claim(app, cfg, 'apex')).status).toBe(403);
  });

  it('gives the name for a certificate the wallet holds, once per circuit', async () => {
    const cfg = config();
    const { app, chain: fake, repos } = build(cfg);
    const first = await claim(app, cfg, 'apex', '7');
    expect(first.status).toBe(201);
    expect(fake.registrations).toEqual(['apex']);
    expect(await repos.certificateBonuses.findByCircuit(PROCESSOR, '7')).toMatchObject({ claimedLabel: 'apex' });
    // The ordinary invitation is untouched.
    expect(await repos.invitationClaims.findByWallet(owner.address)).toBeNull();

    const again = await claim(app, cfg, 'bolt', '7');
    expect(again.status).toBe(409);
    expect(again.body.errors[0].code).toBe('CERTIFICATE_USED');

    // A second certificate is worth a second name.
    expect((await claim(app, cfg, 'bolt', '8')).status).toBe(201);
  });

  it('leaves the wallet its free long name', async () => {
    const cfg = config();
    const { app } = build(cfg);
    expect((await claim(app, cfg, 'apex', '7')).status).toBe(201);
    expect((await claim(app, cfg, 'atlasbot')).status).toBe(201);
  });

  it('refuses a circuit held by someone else, or one that is not the spending rule', async () => {
    const cfg = config();
    const { app } = build(cfg);
    const stranger = await claim(app, cfg, 'apex', '9');
    expect(stranger.status).toBe(403);
    expect(stranger.body.errors[0].code).toBe('CERTIFICATE_INVALID');
    expect((await claim(app, cfg, 'apex', '10')).body.errors[0].code).toBe('CERTIFICATE_INVALID');
  });

  it('does not reach three-character names', async () => {
    const cfg = config();
    const { app } = build(cfg);
    expect((await claim(app, cfg, 'abc', '7')).status).toBe(403);
  });

  it('closes after the cap', async () => {
    const cfg = config(1);
    const { app } = build(cfg);
    expect((await claim(app, cfg, 'apex', '7')).status).toBe(201);
    const closed = await claim(app, cfg, 'bolt', '8');
    expect(closed.body.errors[0].code).toBe('BONUS_CLOSED');
  });

  it('shows the offer on availability and on GET /v1/rules', async () => {
    const cfg = config();
    const { app } = build(cfg);
    const available = await (await app.request(`/v1/names/apex/available?owner=${owner.address}&certificate=7`)).json();
    expect(available.data.certificateBonus).toEqual({ ok: true });
    expect(available.data.invited).toBe(true);
    const rules = await (await app.request('/v1/rules')).json();
    expect(rules.data.bonus).toMatchObject({ open: true, units: 4, given: 0, cap: 1000 });
  });
});
