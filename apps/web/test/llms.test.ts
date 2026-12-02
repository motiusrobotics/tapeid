import { describe, expect, it } from 'vitest';
import { FALLBACK_CONFIG } from '../lib/api.js';
import { buildLLMsText } from '../lib/llms.js';

describe('llms.txt', () => {
  const document = buildLLMsText({
    ...FALLBACK_CONFIG,
    siteUrl: 'https://tapeid.xyz',
    chain: { name: 'xlayer', chainId: 196, explorer: 'https://www.oklink.com/xlayer' },
  });

  it('states the correct network boundary', () => {
    expect(document).toContain('X Layer (chain ID 196)');
    expect(document).toContain('not a generic resolver');
    expect(document).toContain('not an independently audited service');
  });

  it('links the skill and guard interfaces', () => {
    expect(document).toContain('https://tapeid.xyz/skills/tapeid-agent/SKILL.md');
    expect(document).toContain('https://tapeid.xyz/skills/tapeid-agent.zip');
    expect(document).toContain('https://tapeid.xyz/v1/packages/{label}/evaluate');
    expect(document).toContain('https://tapeid.xyz/guard/{label}/prompt.txt');
  });

  it('requires fail-closed payment behavior', () => {
    expect(document).toContain('Only `allow` may continue.');
    expect(document).toContain('`ask` must stop');
    expect(document).toContain('`unproven`');
    expect(document).toContain('moves no funds');
  });
});
