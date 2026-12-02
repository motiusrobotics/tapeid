import { describe, expect, it } from 'vitest';
import { ERC8004_CARD_TYPE, type AgentCard } from '../src/card.js';
import {
  circuitKey,
  packageCircuitsFromCard,
  packageFromCard,
  validateAttachedCircuit,
  validateAttachedCircuits,
  type AttachedCircuit,
} from '../src/package.js';

const payment = {
  role: 'payment',
  template: 'agent-spend',
  chainId: 56,
  processor: '0x1111111111111111111111111111111111111111',
  circuitId: '7',
  active: true,
  configurationHash: `0x${'ab'.repeat(32)}`,
} satisfies AttachedCircuit;

const api = {
  role: 'api',
  template: 'api-access',
  chainId: 56,
  processor: '0x2222222222222222222222222222222222222222',
  circuitId: '9',
  active: true,
} satisfies AttachedCircuit;

const baseCard: AgentCard = {
  type: ERC8004_CARD_TYPE,
  name: 'atlas.tapeid.eth',
  description: 'A test agent',
  image: 'ipfs://image',
  services: [],
  x402Support: false,
  active: true,
  registrations: [],
  tapeid: {
    cardVersion: 3,
    circuits: [payment, api],
  },
};

describe('attached circuit validation', () => {
  it('normalizes addresses and preserves a valid package list', () => {
    const result = validateAttachedCircuits([
      { ...payment, processor: payment.processor.toUpperCase().replace('0X', '0x') },
      api,
    ]);
    expect(result.ok).toBe(true);
    expect(result.circuits?.[0]?.processor).toBe(payment.processor);
  });

  it('rejects duplicate circuit references', () => {
    const result = validateAttachedCircuits([payment, { ...api, processor: payment.processor, circuitId: payment.circuitId }]);
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('repeats the circuit');
  });

  it('rejects a circuit with an invalid role or id', () => {
    const result = validateAttachedCircuit({ ...payment, role: 'Payment Rule', circuitId: 'seven' });
    expect(result.errors).toContain('circuit.role must be a lowercase machine name using letters, digits or hyphens');
    expect(result.errors).toContain('circuit.circuitId must be a decimal string');
  });

  it('requires at least one circuit in an explicit package', () => {
    expect(validateAttachedCircuits([]).ok).toBe(false);
  });
});

describe('single-rule compatibility', () => {
  it('converts legacy tapeid.rules into one payment circuit', () => {
    const card: AgentCard = {
      ...baseCard,
      tapeid: {
        rules: {
          template: 'agent-spend',
          chainId: 56,
          processor: payment.processor,
          circuitId: payment.circuitId,
          unitUsd: 10,
          dailyBudgetUsd: 100,
          payees: [],
        },
      },
    };
    const result = packageCircuitsFromCard(card);
    expect(result.ok).toBe(true);
    expect(result.circuits).toEqual([
      {
        role: 'payment',
        template: 'agent-spend',
        chainId: 56,
        processor: payment.processor,
        circuitId: '7',
        active: true,
      },
    ]);
  });

  it('requires legacy rules to match the declared payment circuit', () => {
    const card: AgentCard = {
      ...baseCard,
      tapeid: {
        circuits: [payment, api],
        rules: {
          template: 'agent-spend',
          chainId: 56,
          processor: '0x3333333333333333333333333333333333333333',
          circuitId: '99',
          unitUsd: 10,
          dailyBudgetUsd: 100,
          payees: [],
        },
      },
    };
    const result = packageCircuitsFromCard(card);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('tapeid.rules must reference a circuit listed in tapeid.circuits');
  });

  it('requires the circuit referenced by legacy rules to have the payment role', () => {
    const card: AgentCard = {
      ...baseCard,
      tapeid: {
        circuits: [{ ...payment, role: 'api' }, api],
        rules: {
          template: 'agent-spend',
          chainId: 56,
          processor: payment.processor,
          circuitId: payment.circuitId,
          unitUsd: 10,
          dailyBudgetUsd: 100,
          payees: [],
        },
      },
    };
    const result = packageCircuitsFromCard(card);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain('the circuit referenced by tapeid.rules must have role "payment"');
  });
});

describe('packageFromCard', () => {
  it('returns the name, signed card version and all circuits', () => {
    const result = packageFromCard(baseCard);
    expect(result).toEqual({
      name: 'atlas.tapeid.eth',
      version: 3,
      circuits: [payment, api],
    });
  });

  it('returns no package for malformed circuit data', () => {
    const result = packageFromCard({
      ...baseCard,
      tapeid: { circuits: [payment, { ...api, chainId: 0 }] },
    });
    expect(result).toBeNull();
  });

  it('uses one stable key per chain, processor and circuit id', () => {
    expect(circuitKey(payment)).toBe(`56:${payment.processor}:7`);
    expect(circuitKey({ ...payment, processor: payment.processor.toUpperCase().replace('0X', '0x') })).toBe(
      `56:${payment.processor}:7`,
    );
  });
});
