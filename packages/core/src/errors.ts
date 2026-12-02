export type TapeIDErrorCode =
  | 'EMPTY_LABEL'
  | 'INVALID_NAME'
  | 'INVALID_CHARACTER'
  | 'LABEL_TOO_SHORT'
  | 'LABEL_TOO_LONG'
  | 'LABEL_TOO_MANY_BYTES'
  | 'MIXED_SCRIPT'
  | 'EMOJI_NOT_ALLOWED'
  | 'RESERVED_NAME'
  | 'NAME_TAKEN'
  | 'NOT_FREE_TIER'
  | 'QUOTA_EXCEEDED'
  | 'SPONSORSHIP_EXCEEDED'
  | 'INVALID_CONFIG'
  | 'INVALID_CARD'
  | 'INVALID_SIGNATURE'
  | 'INVALID_PRICE'
  | 'EXPIRED';

export interface TapeIDErrorJson {
  code: TapeIDErrorCode;
  message: string;
  details: Record<string, unknown>;
}

/**
 * Every rejection carries a stable machine code. The API layer turns these into
 * `{ summary, errors[] }` responses so that a human sentence is always present.
 */
export class TapeIDError extends Error {
  readonly code: TapeIDErrorCode;
  readonly details: Record<string, unknown>;

  constructor(
    code: TapeIDErrorCode,
    message: string,
    details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'TapeIDError';
    this.code = code;
    this.details = details;
  }

  toJSON(): TapeIDErrorJson {
    return { code: this.code, message: this.message, details: this.details };
  }
}

export function isTapeIDError(value: unknown): value is TapeIDError {
  return value instanceof TapeIDError;
}
