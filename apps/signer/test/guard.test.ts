import { describe, expect, it, vi } from 'vitest';
import type { Address } from 'viem';
import { evaluatePayment, guardedPaymentMessage } from '../src/guard.js';

const PAYEE = '0x1111111111111111111111111111111111111111' as Address;
const PAYER = '0x2222222222222222222222222222222222222222' as Address;

describe('package payment guard', () => {
  it('returns an allow decision and receipt hash', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: {
            decision: 'allow',
            receiptHash: `0x${'ab'.repeat(32)}`,
            results: [{ decision: 'allow' }],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    ) as unknown as typeof fetch;
    const result = await evaluatePayment(
      {
        name: 'atlas',
        amountUsd: 25,
        spentTodayUsd: 10,
        payee: PAYEE,
        humanApproved: false,
      },
      'http://127.0.0.1:3001',
      fetchImpl,
    );
    expect(result.decision).toBe('allow');
    expect(result.receiptHash).toBe(`0x${'ab'.repeat(32)}`);
  });

  it('fails closed when TapeID cannot prove a decision', async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ errors: [{ message: 'no package' }] }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      }),
    ) as unknown as typeof fetch;
    await expect(
      evaluatePayment(
        {
          name: 'atlas',
          amountUsd: 25,
          spentTodayUsd: 0,
          payee: PAYEE,
          humanApproved: false,
        },
        'http://127.0.0.1:3001',
        fetchImpl,
      ),
    ).rejects.toThrow('no package');
  });

  it('binds the signed authorization to payer, payee, amount and expiry', () => {
    const message = guardedPaymentMessage({
      evaluation: {
        decision: 'allow',
        receiptHash: `0x${'ab'.repeat(32)}`,
        results: [],
      },
      payer: PAYER,
      payment: {
        name: 'atlas',
        amountUsd: 25,
        spentTodayUsd: 10,
        payee: PAYEE,
        humanApproved: false,
      },
      issuedAt: 100,
      expiresAt: 160,
    });
    expect(JSON.parse(message)).toMatchObject({
      type: 'TapeIDGuardedPayment',
      package: 'atlas',
      payer: PAYER,
      payee: PAYEE,
      amountUsd: 25,
      expiresAt: 160,
    });
  });
});
