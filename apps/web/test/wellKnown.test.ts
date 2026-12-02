import { describe, expect, it } from 'vitest';
import { FALLBACK_CONFIG } from '../lib/api.js';
import { GATEWAY_URL, buildWellKnown } from '../lib/wellKnown.js';

describe('TapeID well-known discovery document', () => {
  it('starts without inherited deployment addresses or gateways', () => {
    expect(FALLBACK_CONFIG.l2Registry).toBeNull();
    expect(FALLBACK_CONFIG.registrar).toBeNull();
    expect(GATEWAY_URL).toBeNull();
  });

  it('states the undeployed status and lack of TapeOut integration', () => {
    const document = buildWellKnown(FALLBACK_CONFIG);
    expect(document.deployment).toEqual({
      status: 'not-deployed',
      tapeOutIntegrated: false,
      anchors: 0,
    });
    expect(document.gateway).toBeNull();
    expect(document.rootEnsName).toBe('tapeid.eth');
    expect(document.api.nameLookup).toBe('https://tapeid.xyz/v1/names/{name}');
  });

  it('describes verification formats without presenting them as deployed services', () => {
    const document = buildWellKnown(FALLBACK_CONFIG);
    expect(document.verification.steps).toHaveLength(3);
    expect(document.verification.steps[0]?.how).toContain('owner(bytes32)');
    expect(document.verification.steps[0]?.how).toContain('<registry>');
    expect(document.verification.summary).toContain('do not assert');
    expect(document.notVerified.map((entry) => entry.claim)).toEqual([
      'the operator behind a name',
      'an independent verdict',
      'a deployed TapeID identity, gateway or record system',
    ]);
  });

  it('refuses contradictory configured contracts without a deployment record', () => {
    expect(() => buildWellKnown({
      ...FALLBACK_CONFIG,
      registrar: '0x0000000000000000000000000000000000000001',
    })).toThrow('an outside party can check');
  });

  it('describes a testnet deployment honestly instead of presenting it as production', () => {
    const document = buildWellKnown({
      ...FALLBACK_CONFIG,
      chain: {
        ...FALLBACK_CONFIG.chain,
        name: 'sepolia',
        chainId: 11155111,
        explorer: 'https://sepolia.etherscan.io',
      },
      l2Registry: '0x0000000000000000000000000000000000000001',
      registrar: '0x0000000000000000000000000000000000000002',
    });
    expect(document.chain.registry).toBe('0x0000000000000000000000000000000000000001');
    expect(document.chain.registrar).toBe('0x0000000000000000000000000000000000000002');
    expect(document.deployment).toEqual({
      status: 'testnet-demo',
      tapeOutIntegrated: false,
      anchors: 0,
    });
    expect(document.legalDisclaimer.en).toContain('functional testnet');
    expect(document.notVerified[2]?.claim).toContain('production or audited');
  });

  it('uses local contact details and carries the legal disclaimer', () => {
    const document = buildWellKnown(FALLBACK_CONFIG);
    expect(document.contact).toBe('support@tapeid.xyz');
    expect(document.legalDisclaimer.en).toContain('independent');
    expect(JSON.stringify(document)).not.toMatch(/[\u4e00-\u9fff]/);
  });
});
