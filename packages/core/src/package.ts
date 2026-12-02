import type { AgentCard } from './card.js';
import type { RulesCertificate } from './rules.js';

/**
 * An attached circuit is a reference to one immutable TapeOut circuit plus the
 * role it plays in a TapeID identity package.
 *
 * The circuit logic lives on chain. Mutable values such as a daily budget or
 * an allowlist belong to the signed card version, not to this reference.
 */
export interface AttachedCircuit {
  /** Stable machine role, for example "payment", "api" or "game". */
  role: string;
  /** Circuit template or profile, for example "agent-spend". */
  template: string;
  chainId: number;
  processor: string;
  /** Decimal string, matching the TapeOut circuit id. */
  circuitId: string;
  /** Whether this circuit participates in active package decisions. */
  active: boolean;
  /** Hash of the signed configuration associated with this circuit. */
  configurationHash?: string;
}

export interface TapeIDPackage {
  name: string;
  version: number;
  circuits: AttachedCircuit[];
}

export interface PackageValidation {
  ok: boolean;
  errors: string[];
  circuits?: AttachedCircuit[];
}

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const ROLE = /^[a-z][a-z0-9-]{0,31}$/;
const CIRCUIT_ID = /^[0-9]{1,30}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function circuitKey(circuit: Pick<AttachedCircuit, 'chainId' | 'processor' | 'circuitId'>): string {
  return `${circuit.chainId}:${circuit.processor.toLowerCase()}:${circuit.circuitId}`;
}

export function validateAttachedCircuit(
  value: unknown,
  path = 'circuit',
): { errors: string[]; circuit?: AttachedCircuit } {
  const errors: string[] = [];
  if (!isRecord(value)) return { errors: [`${path} must be an object`] };

  if (typeof value.role !== 'string' || !ROLE.test(value.role)) {
    errors.push(`${path}.role must be a lowercase machine name using letters, digits or hyphens`);
  }
  if (typeof value.template !== 'string' || value.template.trim().length === 0) {
    errors.push(`${path}.template must be a non-empty string`);
  }
  if (!Number.isInteger(value.chainId) || (value.chainId as number) <= 0) {
    errors.push(`${path}.chainId must be a positive integer`);
  }
  if (typeof value.processor !== 'string' || !ADDRESS.test(value.processor)) {
    errors.push(`${path}.processor must be an address`);
  }
  if (typeof value.circuitId !== 'string' || !CIRCUIT_ID.test(value.circuitId)) {
    errors.push(`${path}.circuitId must be a decimal string`);
  }
  if (typeof value.active !== 'boolean') {
    errors.push(`${path}.active must be a boolean`);
  }
  if (value.configurationHash !== undefined) {
    if (typeof value.configurationHash !== 'string' || !BYTES32.test(value.configurationHash)) {
      errors.push(`${path}.configurationHash must be a 32-byte hex string when present`);
    }
  }

  if (errors.length > 0) return { errors };
  return {
    errors: [],
    circuit: {
      role: value.role as string,
      template: (value.template as string).trim(),
      chainId: value.chainId as number,
      processor: (value.processor as string).toLowerCase(),
      circuitId: value.circuitId as string,
      active: value.active as boolean,
      ...(value.configurationHash
        ? { configurationHash: (value.configurationHash as string).toLowerCase() }
        : {}),
    },
  };
}

/**
 * Validate the canonical multi-circuit list.
 *
 * Duplicate circuit ids are refused because one immutable circuit cannot be
 * both two different roles in one package. Chain, processor and circuit id
 * together form the identity because every processor has its own sequence.
 */
export function validateAttachedCircuits(
  value: unknown,
  path = 'tapeid.circuits',
): PackageValidation {
  if (!Array.isArray(value)) {
    return { ok: false, errors: [`${path} must be an array`] };
  }
  if (value.length === 0) {
    return { ok: false, errors: [`${path} must contain at least one circuit`] };
  }

  const errors: string[] = [];
  const circuits: AttachedCircuit[] = [];
  const seen = new Map<string, number>();

  value.forEach((entry, index) => {
    const result = validateAttachedCircuit(entry, `${path}[${index}]`);
    errors.push(...result.errors);
    if (!result.circuit) return;
    const key = circuitKey(result.circuit);
    const previous = seen.get(key);
    if (previous !== undefined) {
      errors.push(`${path}[${index}] repeats the circuit at ${path}[${previous}]`);
      return;
    }
    seen.set(key, index);
    circuits.push(result.circuit);
  });

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, errors: [], circuits };
}

/** Turn the current single-rule field into a package circuit reference. */
export function circuitFromRulesCertificate(rules: RulesCertificate): AttachedCircuit {
  return {
    role: 'payment',
    template: rules.template,
    chainId: rules.chainId,
    processor: rules.processor.toLowerCase(),
    circuitId: rules.circuitId,
    active: true,
  };
}

/**
 * Resolve the circuit list for a card while the single-rule format is being
 * migrated to the package format.
 *
 * - Legacy card: only `tapeid.rules` exists, so it becomes one "payment"
 *   circuit.
 * - New card: `tapeid.circuits` is the source of truth. If `tapeid.rules` is
 *   also present, it must reference one of those circuits so readers never see
 *   two contradictory answers.
 */
export function packageCircuitsFromCard(card: AgentCard): PackageValidation {
  const extension = card.tapeid;
  if (!extension?.circuits) {
    if (!extension?.rules) {
      return { ok: true, errors: [], circuits: [] };
    }
    return { ok: true, errors: [], circuits: [circuitFromRulesCertificate(extension.rules)] };
  }

  const result = validateAttachedCircuits(extension.circuits);
  if (!result.ok) return result;

  if (extension.rules) {
    const legacy = circuitFromRulesCertificate(extension.rules);
    const match = result.circuits?.find((circuit) => circuitKey(circuit) === circuitKey(legacy));
    if (!match) {
      return {
        ok: false,
        errors: ['tapeid.rules must reference a circuit listed in tapeid.circuits'],
      };
    }
    if (match.role !== 'payment') {
      return {
        ok: false,
        errors: ['the circuit referenced by tapeid.rules must have role "payment"'],
      };
    }
  }

  return result;
}

/** Build the public identity-package view from a validated card. */
export function packageFromCard(card: AgentCard): TapeIDPackage | null {
  const result = packageCircuitsFromCard(card);
  if (!result.ok) return null;
  return {
    name: card.name,
    version: card.tapeid?.cardVersion ?? 1,
    circuits: result.circuits ?? [],
  };
}
