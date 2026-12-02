import { describe, expect, it } from 'vitest';
import { buildGuardSystemPrompt, buildGuardTestPrompt, type GuardPromptContext } from '../lib/guardPrompt.js';

const context: GuardPromptContext = {
  siteUrl: 'https://tapeid.xyz',
  chainName: 'xlayer',
  chainId: 196,
  fullName: 'richtest.tapeid.eth',
  processor: '0x1bc82948c77947bf7383e87e6dd4115cac94752f',
  circuitId: '5',
  dailyBudgetUsd: 100,
  unitUsd: 10,
  payees: ['0x000000000000000000000000000000000000beef'],
  endpoint: 'https://tapeid.xyz/v1/packages/richtest/evaluate',
};

describe('TapeID guard prompts', () => {
  it('installs fixed context once so user messages can stay short', () => {
    const prompt = buildGuardSystemPrompt(context);
    expect(prompt).toContain('installed once');
    expect(prompt).toContain('Short user requests are expected');
    expect(prompt).toContain('transfer 2000 USDT');
    expect(prompt).toContain('$100 daily budget');
    expect(prompt).toContain('X Layer (chain ID 196)');
  });

  it('states the separation between card configuration and NFT netlist', () => {
    const prompt = buildGuardSystemPrompt(context);
    expect(prompt).toContain('Do not resolve this TapeID name through a generic Ethereum ENS resolver');
    expect(prompt).toContain('Do not search the processor ABI');
    expect(prompt).toContain(context.endpoint);
  });

  it('keeps the reproducible three-case acceptance test', () => {
    const prompt = buildGuardTestPrompt(context);
    expect(prompt).toContain('Unknown payee requests $20 without approval');
    expect(prompt).toContain('Expected decision: allow');
    expect(prompt).toContain('Expected decision: deny');
    expect(prompt).toContain('receiptHash');
    expect(prompt).not.toContain('private key: 0x');
  });
});
