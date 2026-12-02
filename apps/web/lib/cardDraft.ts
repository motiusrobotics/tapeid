import {
  CARD_FIELDS,
  ERC8004_CARD_TYPE,
  defaultAvatarDataUri,
  defaultVisibility,
  validateCard,
  type AgentCard,
  type AgentService,
  type AttachedCircuit,
  type CardField,
  type FieldVisibility,
  type RulesCertificate,
  type VisibilityMap,
} from '@tapeid/core/browser';
import type { RedactedCard } from './api';

export interface CardDraft {
  description: string;
  image: string;
  host: string;
  contact: string;
  payoutAddress: string;
  agentId?: string;
  services: AgentService[];
  visibility: VisibilityMap;
  /** Rule certificate; kept as published unless the owner removes or replaces it. */
  rules?: RulesCertificate | null;
  /** Package circuits; kept as published unless replaced by a checkout handoff. */
  circuits?: AttachedCircuit[] | null;
}

export const EMPTY_DRAFT: Omit<CardDraft, 'visibility'> = {
  description: '',
  image: '',
  host: '',
  contact: '',
  payoutAddress: '',
  agentId: '',
  services: [],
};

/** Fields an owner can publish. Name and address are always public. */
export const EDITABLE_FIELDS: CardField[] = [
  'description',
  'image',
  'services',
  'host',
  'contact',
  'payoutAddress',
];

export const FIELD_LABELS: Partial<Record<CardField, string>> = {
  description: 'Description',
  image: 'Image',
  services: 'Service endpoints',
  host: 'Runs on',
  contact: 'Contact',
  payoutAddress: 'Payout address',
};

export const VISIBILITY_LABELS: Record<FieldVisibility, string> = {
  public: 'Public',
  'certified-only': 'Certified parties only',
  private: 'Private',
};

/**
 * Seeds the editor from what the API could serve. Private fields are absent by
 * design, so they start empty — the editor must not pretend it knows them.
 */
/**
 * Seeds the editor from what the API could serve, plus a usable avatar for a
 * card that has none.
 *
 * `image` is required by ERC-8004, so an empty image field is a dead end: the
 * owner fills in a description, presses publish, and is told to go and find an
 * image. A generated avatar removes that wall. It is a placeholder in the open —
 * visible in the field, replaceable with one click, and never invented for a
 * card the owner already published (their own image wins).
 */
export function draftFromPublished(card: RedactedCard | null, label = ''): CardDraft {
  return {
    ...EMPTY_DRAFT,
    description: card?.description ?? '',
    image: card?.image ?? (label ? defaultAvatarDataUri(label) : ''),
    host: card?.host ?? '',
    contact: card?.contact ?? '',
    payoutAddress: card?.payoutAddress ?? '',
    agentId: card?.agentId ?? '',
    services: card?.services ?? [],
    visibility: defaultVisibility(),
    rules: card?.rules ?? null,
    circuits: card?.circuits ?? null,
  };
}

export interface BuildResult {
  ok: boolean;
  card?: AgentCard;
  errors: string[];
  warnings: string[];
}

/**
 * Builds the exact document that will be stored and signed. Any normalisation
 * at the API would change the bytes the owner signed, so this is the whole
 * document and the API stores it verbatim.
 */
export function buildCard(
  draft: CardDraft,
  input: { fullName: string; ensName?: string },
): BuildResult {
  const card = {
    type: ERC8004_CARD_TYPE,
    name: input.fullName,
    description: draft.description,
    image: draft.image,
    services: draft.services.filter((service) => service.name && service.endpoint),
    x402Support: false,
    active: true,
    registrations: [],
    tapeid: {
      ensName: input.ensName ?? input.fullName,
      ...(draft.host ? { host: draft.host } : {}),
      ...(draft.contact ? { contact: draft.contact } : {}),
      ...(draft.payoutAddress ? { payoutAddress: draft.payoutAddress } : {}),
      ...(draft.agentId?.trim() ? { agentId: draft.agentId.trim().toLowerCase() } : {}),
      visibility: draft.visibility,
      ...(draft.rules ? { rules: draft.rules } : {}),
      ...(draft.circuits?.length ? { circuits: draft.circuits } : {}),
    },
  };

  const validation = validateCard(card);
  if (!validation.ok) return { ok: false, errors: validation.errors, warnings: [] };
  return { ok: true, card: validation.card, errors: [], warnings: validation.warnings };
}

/** Only the fields the owner marked public end up visible to a stranger. */
export function publicFieldCount(visibility: VisibilityMap): number {
  return CARD_FIELDS.filter((field) => visibility[field] === 'public').length;
}

/**
 * A certificate taped out on /rules waits here until the owner publishes the
 * card. Session storage only: it is a hand-over between two pages, and the
 * certificate itself is on chain whatever happens to this copy.
 */
const PENDING_RULES_PREFIX = 'tapeid.pendingRules:';

export function savePendingRules(label: string, rules: RulesCertificate): void {
  try {
    window.sessionStorage.setItem(PENDING_RULES_PREFIX + label, JSON.stringify(rules));
  } catch {
    // Storage can be off; the page then shows the value to copy instead.
  }
}

export function takePendingRules(label: string): RulesCertificate | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_RULES_PREFIX + label);
    return raw ? (JSON.parse(raw) as RulesCertificate) : null;
  } catch {
    return null;
  }
}

export function clearPendingRules(label: string): void {
  try {
    window.sessionStorage.removeItem(PENDING_RULES_PREFIX + label);
  } catch {
    // nothing to clear
  }
}

const PENDING_CIRCUITS_PREFIX = 'tapeid.pendingCircuits:';

export function savePendingCircuits(label: string, circuits: AttachedCircuit[]): void {
  try {
    window.sessionStorage.setItem(PENDING_CIRCUITS_PREFIX + label, JSON.stringify(circuits));
  } catch {
    // The checkout result is still on chain; publishing can use a manual ref.
  }
}

export function takePendingCircuits(label: string): AttachedCircuit[] | null {
  try {
    const raw = window.sessionStorage.getItem(PENDING_CIRCUITS_PREFIX + label);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as AttachedCircuit[]) : null;
  } catch {
    return null;
  }
}

export function clearPendingCircuits(label: string): void {
  try {
    window.sessionStorage.removeItem(PENDING_CIRCUITS_PREFIX + label);
  } catch {
    // nothing to clear
  }
}
