/**
 * Rule certificates: the shape of the `tapeid.rules` field on a name card.
 *
 * A certificate says "this name's agent spends by this rule". The rule itself
 * is a NAND circuit taped out on TapeOut (BNB Chain); the card only points at
 * it and carries the owner's two numbers (the daily budget and the payees it
 * may pay without asking). The judging lives in @tapeid/circuit; this module
 * only checks the shape, so the card validator and the API can use it without
 * pulling in the compiler.
 *
 * A certificate is a public promise. It is always published, whatever the
 * card's visibility map says about other fields.
 */

export const RULES_TEMPLATES = ['agent-spend'] as const;
export type RulesTemplate = (typeof RULES_TEMPLATES)[number];

/** Sizes of one step of money the circuit counts in. */
export const RULES_UNITS_USD = [1, 10, 100] as const;

/**
 * The spending circuit counts in 4-bit steps where 15 means "15 or more", so a
 * daily budget above 14 steps could not be told apart from a bigger payment.
 */
export const RULES_MAX_BUDGET_STEPS = 14;
export const RULES_MAX_PAYEES = 32;

export interface RulesCertificate {
  template: RulesTemplate;
  /** Chain the circuit lives on (56 for BNB Chain). */
  chainId: number;
  /** TapeOut processor holding the circuit. */
  processor: string;
  /** Circuit id on that processor, as a decimal string. */
  circuitId: string;
  /** One step of money, in USD: 1, 10 or 100. */
  unitUsd: number;
  /** Most the agent may send per UTC day, in USD. */
  dailyBudgetUsd: number;
  /** Payees the agent may pay without asking, lowercase addresses. */
  payees: string[];
}

export interface RulesValidation {
  ok: boolean;
  errors: string[];
  certificate?: RulesCertificate;
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export function validateRulesCertificate(value: unknown): RulesValidation {
  const errors: string[] = [];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, errors: ['rules must be an object'] };
  }
  const v = value as Record<string, unknown>;

  if (!RULES_TEMPLATES.includes(v.template as RulesTemplate)) {
    errors.push(`rules.template must be one of ${RULES_TEMPLATES.join(', ')}`);
  }
  if (!Number.isInteger(v.chainId) || (v.chainId as number) <= 0) {
    errors.push('rules.chainId must be a positive integer');
  }
  if (typeof v.processor !== 'string' || !ADDRESS.test(v.processor)) {
    errors.push('rules.processor must be an address');
  }
  if (typeof v.circuitId !== 'string' || !/^[0-9]{1,30}$/.test(v.circuitId)) {
    errors.push('rules.circuitId must be a decimal string');
  }
  if (!RULES_UNITS_USD.includes(v.unitUsd as (typeof RULES_UNITS_USD)[number])) {
    errors.push(`rules.unitUsd must be one of ${RULES_UNITS_USD.join(', ')}`);
  }
  const unit = typeof v.unitUsd === 'number' ? v.unitUsd : 0;
  if (typeof v.dailyBudgetUsd !== 'number' || !Number.isFinite(v.dailyBudgetUsd) || v.dailyBudgetUsd <= 0) {
    errors.push('rules.dailyBudgetUsd must be a positive number');
  } else if (unit > 0 && v.dailyBudgetUsd > unit * RULES_MAX_BUDGET_STEPS) {
    errors.push(
      `rules.dailyBudgetUsd must be at most ${unit * RULES_MAX_BUDGET_STEPS} when unitUsd is ${unit} (the circuit counts up to ${RULES_MAX_BUDGET_STEPS} steps exactly)`,
    );
  }
  if (!Array.isArray(v.payees)) {
    errors.push('rules.payees must be an array of addresses');
  } else {
    if (v.payees.length > RULES_MAX_PAYEES) errors.push(`rules.payees holds at most ${RULES_MAX_PAYEES} addresses`);
    if (v.payees.some((payee) => typeof payee !== 'string' || !ADDRESS.test(payee))) {
      errors.push('rules.payees must only hold addresses');
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    certificate: {
      template: v.template as RulesTemplate,
      chainId: v.chainId as number,
      processor: (v.processor as string).toLowerCase(),
      circuitId: v.circuitId as string,
      unitUsd: v.unitUsd as number,
      dailyBudgetUsd: v.dailyBudgetUsd as number,
      payees: [...new Set((v.payees as string[]).map((payee) => payee.toLowerCase()))],
    },
  };
}
