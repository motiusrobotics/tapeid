import { labelFromFullName, normalizeLabel, type BilingualText } from '@tapeid/core';

/** Small helpers shared by app.ts and the route modules. */
export interface ApiMeta {
  asOf: string;
  chain: string;
  chainId: number;
  verified: boolean;
  root: string;
}

export function toLabel(raw: string, rootName: string): string {
  const decoded = decodeURIComponent(raw).trim();
  if (decoded.toLowerCase().endsWith(`.${rootName.toLowerCase()}`)) {
    return labelFromFullName(decoded, rootName).normalized;
  }
  return normalizeLabel(decoded).normalized;
}

export function boom(
  code: string,
  message: string,
  summary: BilingualText,
): { code: string; message: string; summary: BilingualText } {
  return { code, message, summary };
}

