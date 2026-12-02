import type { Address, Hex } from 'viem';

export interface PaymentGuardInput {
  name: string;
  amountUsd: number;
  spentTodayUsd: number;
  payee: Address;
  humanApproved: boolean;
}

export interface PackageDecision {
  decision: 'allow' | 'ask' | 'deny' | 'unproven' | 'computed';
  receiptHash: Hex;
  results: Array<{ decision: string; reason?: string }>;
}

/**
 * Ask the TapeID API before signing. A network failure is fail-closed: no
 * signature is produced without a successful evaluation.
 */
export async function evaluatePayment(
  input: PaymentGuardInput,
  apiUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<PackageDecision> {
  const url = `${apiUrl.replace(/\/$/, '')}/v1/packages/${encodeURIComponent(input.name)}/evaluate`;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      role: 'payment',
      payment: {
        amountUsd: input.amountUsd,
        spentTodayUsd: input.spentTodayUsd,
        payee: input.payee,
        humanApproved: input.humanApproved,
      },
    }),
  });
  const body = (await response.json().catch(() => null)) as
    | { data?: PackageDecision; errors?: Array<{ message?: string }> }
    | null;
  if (!response.ok || !body?.data || !/^0x[0-9a-f]{64}$/i.test(body.data.receiptHash)) {
    const reason = body?.errors?.[0]?.message ?? `TapeID evaluation failed with HTTP ${response.status}`;
    throw new Error(reason);
  }
  return body.data;
}

export function guardedPaymentMessage(input: {
  evaluation: PackageDecision;
  payer: Address;
  payment: PaymentGuardInput;
  issuedAt: number;
  expiresAt: number;
}): string {
  return JSON.stringify({
    type: 'TapeIDGuardedPayment',
    version: 1,
    package: input.payment.name,
    decision: input.evaluation.decision,
    receiptHash: input.evaluation.receiptHash,
    payer: input.payer,
    payee: input.payment.payee,
    amountUsd: input.payment.amountUsd,
    spentTodayUsd: input.payment.spentTodayUsd,
    issuedAt: input.issuedAt,
    expiresAt: input.expiresAt,
  });
}
