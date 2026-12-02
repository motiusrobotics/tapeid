import { describe, expect, it } from 'vitest';
import {
  AGENT_PROMPT,
  ASK_TXT,
  L2_REGISTRY_ADDRESS,
  MCP_CONFIG_JSON,
  MCP_URL,
  SITE_URL,
} from '../lib/agentPrompt.js';

describe('TapeID development agent instructions', () => {
  it('uses the public domain and a TapeID MCP key', () => {
    expect(SITE_URL).toBe('https://tapeid.xyz');
    const parsed = JSON.parse(MCP_CONFIG_JSON) as { mcpServers: Record<string, { url: string }> };
    expect(parsed.mcpServers.tapeid?.url).toBe(MCP_URL);
  });

  it('points agents at the live guard endpoints without advertising MCP as production', () => {
    expect(ASK_TXT).toContain('/v1/packages/<label>/evaluate');
    expect(ASK_TXT).toContain('/guard/<label>/prompt.txt');
    expect(ASK_TXT).toContain('/guard/<label>/system.txt');
    expect(ASK_TXT).toContain('/skills/tapeid-agent/SKILL.md');
    expect(ASK_TXT).toContain('/llms.txt');
    expect(ASK_TXT).toContain('https://tapeid.xyz/mcp');
    expect(ASK_TXT).not.toContain(MCP_CONFIG_JSON);
  });

  it('states the X Layer and enforcement boundaries', () => {
    for (const text of [AGENT_PROMPT, ASK_TXT]) {
      expect(text.toLowerCase()).toContain('x layer');
      expect(text).not.toContain('free for any wallet');
      expect(text).not.toContain('pays the gas');
    }
    expect(ASK_TXT.toLowerCase()).toContain('not an independently audited service');
    expect(ASK_TXT.toLowerCase()).toContain('not wallet enforcement');
    expect(ASK_TXT).toContain(`${SITE_URL}/.well-known/tapeid.json`);
  });

  it('does not inherit a live registry', () => {
    expect(L2_REGISTRY_ADDRESS).toBe('');
    expect(ASK_TXT).not.toContain('registry admin is a hot wallet');
  });
});
