import { FALLBACK_CONFIG } from './api';

export const ASK_TXT_VERSION = '4.0 · 2026-12-02';
export const SITE_URL = FALLBACK_CONFIG.siteUrl;
export const MCP_URL = `${SITE_URL}/mcp`;

export const AGENT_PROMPT = [
  'Test the TapeID payment guard on X Layer mainnet.',
  '',
  `1. Read ${SITE_URL}/ask.txt.`,
  '2. Read the name-specific instructions at /guard/<label>/prompt.txt.',
  '3. Before any payment, POST the proposed request to /v1/packages/<label>/evaluate.',
  '4. Obey allow, ask, deny. On unproven or a network error, fail closed and do not pay.',
  '5. This is an independent mainnet hackathon deployment, not an independently audited service.',
  '6. Never ask for a private key or seed phrase. Report exact responses; never invent chain facts.',
].join('\n');

export const AGENT_PROMPT_ZH = AGENT_PROMPT;

export const MCP_CONFIG_JSON = [
  '{',
  '  "mcpServers": {',
  '    "tapeid": {',
  '      "type": "http",',
  `      "url": "${MCP_URL}"`,
  '    }',
  '  }',
  '}',
].join('\n');

export const L2_REGISTRY_ADDRESS = FALLBACK_CONFIG.l2Registry ?? '';

export const ASK_TXT = [
  'TAPEID — PAYMENT-GUARD RULES FOR AIs',
  '====================================',
  `${SITE_URL} · X Layer mainnet deployment. Independent project, not audited.`,
  `Version ${ASK_TXT_VERSION}`,
  '',
  'WHAT THIS IS',
  'A TapeID name can point to an immutable TapeOut circuit that decides whether an',
  'AI wallet should allow, ask a person about, or refuse a proposed payment. The',
  'owner signs the public card; the Circuit NFT defines the decision logic.',
  '',
  'PUBLIC INTERFACE',
  `- GET  ${SITE_URL}/v1/names/<label>`,
  `- GET  ${SITE_URL}/v1/packages/<label>`,
  `- POST ${SITE_URL}/v1/packages/<label>/evaluate`,
  `- GET  ${SITE_URL}/guard/<label>/prompt.txt`,
  `- GET  ${SITE_URL}/guard/<label>/system.txt`,
  `- GET  ${SITE_URL}/skills/tapeid-agent/SKILL.md`,
  `- GET  ${SITE_URL}/llms.txt`,
  `- GET  ${SITE_URL}/.well-known/tapeid.json`,
  '',
  'PAYMENT GUARD ORDER',
  '1. Build the exact payment request: amountUsd, spentTodayUsd, payee, humanApproved.',
  '2. Ask the evaluate endpoint before signing anything.',
  '3. allow: proceed. ask: stop and request approval for that exact request.',
  '4. deny: refuse. unproven or network error: fail closed and refuse.',
  '5. Never report a simulated decision as a completed payment.',
  '6. Do not search the Circuit NFT ABI for budget or payee getters. The immutable',
  '   circuit and the signed card configuration are separate; the evaluate',
  '   endpoint applies the card to the circuit.',
  '7. TapeID names are resolved through the TapeID API, not a generic ENS resolver.',
  '',
  'HARD RULES',
  '- This is an X Layer mainnet hackathon deployment, not an independently audited service.',
  '- Do not claim an external audit, guaranteed safety or production finality.',
  '- Never ask for a private key or seed phrase in chat.',
  '- A rule evaluation is not wallet enforcement unless the signer calls it and refuses to sign.',
  '- Report exactly what a tool returned; never fill gaps with plausible values.',
  '',
  'MORE',
  `- ${SITE_URL}/verify                    verification interface`,
  `- ${SITE_URL}/trust                     limitations`,
  `- Public MCP endpoint: ${SITE_URL}/mcp`,
  '',
  `QUESTIONS: ${FALLBACK_CONFIG.supportEmail}`,
  '',
].join('\n');

export const AGENT_TEST_PROMPT = [
  `Read ${SITE_URL}/ask.txt and the name-specific /guard/<label>/prompt.txt file.`,
  'Test only the published payment rule on X Layer mainnet.',
  'Do not spend money. Report exact HTTP status, decision and receiptHash.',
  'Treat ask, deny, unproven and network errors as refusal to proceed.',
].join('\n');
