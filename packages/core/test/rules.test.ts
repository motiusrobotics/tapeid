import { describe, expect, it } from 'vitest';
import { cardDataUri, validateCard, ERC8004_CARD_TYPE, type AgentCard } from '../src/card.js';
import { validateRulesCertificate } from '../src/rules.js';

const rules = {
  template: 'agent-spend',
  chainId: 56,
  processor: '0x6Ac12D578e29D340f178E18eB2C297C7915E011C',
  circuitId: '7',
  unitUsd: 10,
  dailyBudgetUsd: 100,
  payees: ['0x1111111111111111111111111111111111111111', '0x1111111111111111111111111111111111111111'],
};

const card: AgentCard = {
  type: ERC8004_CARD_TYPE,
  name: 'atlas.tapeid.eth',
  description: 'private description',
  image: 'ipfs://bafyimage',
  services: [],
  x402Support: false,
  active: true,
  registrations: [],
  tapeid: { rules: validateRulesCertificate(rules).certificate },
};

describe('rule certificates', () => {
  it('accepts a well formed certificate and normalizes it', () => {
    const result = validateRulesCertificate(rules);
    expect(result.ok).toBe(true);
    expect(result.certificate?.processor).toBe('0x6ac12d578e29d340f178e18eb2c297c7915e011c');
    expect(result.certificate?.payees).toHaveLength(1);
  });

  it('refuses a budget the 4-bit circuit cannot count exactly', () => {
    const result = validateRulesCertificate({ ...rules, dailyBudgetUsd: 150 });
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toContain('at most 140');
  });

  it('lists every problem at once', () => {
    const result = validateRulesCertificate({ template: 'x', chainId: 0, processor: 'nope', circuitId: 7, unitUsd: 3, dailyBudgetUsd: -1, payees: ['bad'] });
    expect(result.errors).toHaveLength(7);
  });

  it('is checked as part of the card', () => {
    expect(validateCard(card).ok).toBe(true);
    const broken = { ...card, tapeid: { rules: { ...rules, circuitId: 'seven' } } };
    const result = validateCard(broken);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]).toContain('tapeid.rules.circuitId');
  });

  it('is published even when every other field is private', () => {
    const envelope = JSON.parse(Buffer.from(cardDataUri(card).split(',')[1] ?? '', 'base64').toString('utf8'));
    expect(envelope.rules).toMatchObject({ template: 'agent-spend', circuitId: '7', dailyBudgetUsd: 100 });
    expect(envelope.description).toBeUndefined();
  });
});
