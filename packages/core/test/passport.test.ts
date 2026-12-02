import { describe, expect, it } from 'vitest';
import {
  PAY_TEXT_KEY,
  aggregatePassport,
  countedTransfers,
  usdCents,
  type CounterpartyContext,
  type PassportRules,
  type StampTransfer,
  type TokenMetadata,
} from '../src/passport.js';

// Fixed world: payer 0xaa…, its owner's other wallet 0xbb…, a name-holding
// payee 0xcc…, a whitelisted payee 0xdd…, and a nobody 0xee….
const PAYER = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const SAME_OWNER = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const NAME_HOLDER = '0xcccccccccccccccccccccccccccccccccccccccc';
const WHITELISTED = '0xdddddddddddddddddddddddddddddddddddddddd';
const NOBODY = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';

const USDG = '0x5fc5360d0400a0fd4f2af552add042d716f1d168';
const USDC = '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913';

const TOKENS: Record<string, TokenMetadata> = {
  [USDG]: { decimals: 6, usdPerToken: 1 },
  [USDC]: { decimals: 6, usdPerToken: 1 },
};

const RULES: PassportRules = {
  minTransferUsd: 0.01,
  perCounterpartyPerDayCap: 3,
  cumulativeBandsUsd: [10, 100, 1000, 5000],
  maxProofs: 5,
};

const CTX: CounterpartyContext = {
  nameOwnerAddresses: new Set([NAME_HOLDER]),
  whitelist: [WHITELISTED],
  payerOwnerAddresses: new Set([PAYER, SAME_OWNER]),
};

let txCounter = 0;
function transfer(overrides: Partial<StampTransfer> = {}): StampTransfer {
  txCounter += 1;
  return {
    chainId: 4663,
    txHash: `0x${txCounter.toString(16).padStart(64, '0')}`,
    logIndex: 0,
    from: PAYER,
    to: NAME_HOLDER,
    token: USDG,
    valueBaseUnits: 1_000_000n, // $1
    blockNumber: 100 + txCounter,
    timestamp: 1_700_000_000 + txCounter * 60,
    ...overrides,
  };
}

describe('usdCents', () => {
  it('converts 6-decimal stablecoin base units to integer cents', () => {
    expect(usdCents({ token: USDG, valueBaseUnits: 1_000_000n }, TOKENS)).toBe(100);
    expect(usdCents({ token: USDC, valueBaseUnits: 10_000n }, TOKENS)).toBe(1);
    expect(usdCents({ token: USDG, valueBaseUnits: 1n }, TOKENS)).toBe(0);
  });

  it('returns null for an unknown token', () => {
    expect(usdCents({ token: '0x1234', valueBaseUnits: 1n }, TOKENS)).toBeNull();
  });
});

describe('countedTransfers', () => {
  it('counts a qualifying transfer', () => {
    const counted = countedTransfers([transfer()], CTX, RULES, TOKENS);
    expect(counted).toHaveLength(1);
  });

  it('excludes self-pay to another address of the same owner', () => {
    expect(countedTransfers([transfer({ to: SAME_OWNER })], CTX, RULES, TOKENS)).toHaveLength(0);
    expect(countedTransfers([transfer({ to: PAYER })], CTX, RULES, TOKENS)).toHaveLength(0);
  });

  it('excludes counterparties with no name and no whitelist entry', () => {
    expect(countedTransfers([transfer({ to: NOBODY })], CTX, RULES, TOKENS)).toHaveLength(0);
    // Whitelisted payees qualify even without a name.
    expect(countedTransfers([transfer({ to: WHITELISTED })], CTX, RULES, TOKENS)).toHaveLength(1);
  });

  it('is case-insensitive on addresses', () => {
    expect(
      countedTransfers([transfer({ to: NAME_HOLDER.toUpperCase() })], CTX, RULES, TOKENS),
    ).toHaveLength(1);
  });

  it('drops transfers below the minimum amount', () => {
    expect(countedTransfers([transfer({ valueBaseUnits: 9_999n })], CTX, RULES, TOKENS)).toHaveLength(0);
    // Exactly at the minimum ($0.01) counts.
    expect(countedTransfers([transfer({ valueBaseUnits: 10_000n })], CTX, RULES, TOKENS)).toHaveLength(1);
  });

  it('caps transfers per counterparty per UTC day, keeping the earliest', () => {
    const sameDay = Array.from({ length: 5 }, (_, i) =>
      transfer({ timestamp: 1_700_000_000 + i * 60 }),
    );
    const counted = countedTransfers(sameDay, CTX, RULES, TOKENS);
    expect(counted).toHaveLength(3);
    // The cap is per counterparty: another payee the same day is unaffected.
    const mixed = [...sameDay, transfer({ to: WHITELISTED, timestamp: 1_700_000_100 })];
    expect(countedTransfers(mixed, CTX, RULES, TOKENS)).toHaveLength(4);
    // A new UTC day resets the cap.
    const nextDay = transfer({ to: NAME_HOLDER, timestamp: 1_700_000_000 + 86_400 });
    expect(countedTransfers([...sameDay, nextDay], CTX, RULES, TOKENS)).toHaveLength(4);
  });

  it('drops transfers of tokens it cannot price', () => {
    expect(
      countedTransfers([transfer({ token: '0x9999999999999999999999999999999999999999' })], CTX, RULES, TOKENS),
    ).toHaveLength(0);
  });
});

describe('aggregatePassport', () => {
  it('returns empty stats for no transfers', () => {
    const result = aggregatePassport([], CTX, RULES, TOKENS);
    expect(result.stats).toEqual({
      count: 0,
      counterparties: 0,
      totalUsd: 0,
      band: 0,
      firstAt: null,
      lastAt: null,
      chains: [],
    });
    expect(result.proofs).toEqual([]);
  });

  it('aggregates count, counterparties, total, first/last and chains', () => {
    const t1 = transfer({ to: NAME_HOLDER, valueBaseUnits: 2_000_000n, timestamp: 1_000 });
    const t2 = transfer({ to: NAME_HOLDER, valueBaseUnits: 3_000_000n, timestamp: 2_000 });
    const t3 = transfer({ to: WHITELISTED, chainId: 8453, token: USDC, timestamp: 3_000 });
    const result = aggregatePassport([t3, t1, t2], CTX, RULES, TOKENS);
    expect(result.stats.count).toBe(3);
    expect(result.stats.counterparties).toBe(2);
    expect(result.stats.totalUsd).toBe(6);
    expect(result.stats.firstAt).toBe(1_000);
    expect(result.stats.lastAt).toBe(3_000);
    expect(result.stats.chains).toEqual([4663, 8453]);
  });

  it('assigns cumulative bands at and across boundaries', () => {
    // $10 exactly reaches band 1 (>= first band).
    const atBand = aggregatePassport(
      [transfer({ valueBaseUnits: 10_000_000n })],
      CTX,
      RULES,
      TOKENS,
    );
    expect(atBand.stats.band).toBe(1);
    // $9.99 stays below.
    const belowBand = aggregatePassport(
      [transfer({ valueBaseUnits: 9_990_000n })],
      CTX,
      RULES,
      TOKENS,
    );
    expect(belowBand.stats.band).toBe(0);
    // $6,000 exceeds the last band.
    const topBand = aggregatePassport(
      [transfer({ valueBaseUnits: 6_000_000_000n })],
      CTX,
      RULES,
      TOKENS,
    );
    expect(topBand.stats.band).toBe(4);
  });

  it('returns at most maxProofs proofs, newest first', () => {
    // One per UTC day so the per-day cap does not interfere.
    const transfers = Array.from({ length: 8 }, (_, i) => transfer({ timestamp: 1_000 + i * 86_400 }));
    const result = aggregatePassport(transfers, CTX, RULES, TOKENS);
    expect(result.proofs).toHaveLength(5);
    expect(result.proofs[0].timestamp).toBe(1_000 + 7 * 86_400);
    expect(result.proofs[4].timestamp).toBe(1_000 + 3 * 86_400);
    expect(result.proofs[0].txHash).toBe(transfers[7].txHash);
  });

  it('only counts qualifying transfers into the totals', () => {
    const result = aggregatePassport(
      [
        transfer({ to: NOBODY, valueBaseUnits: 5_000_000n }),
        transfer({ to: SAME_OWNER, valueBaseUnits: 5_000_000n }),
        transfer({ valueBaseUnits: 5_000_000n }),
      ],
      CTX,
      RULES,
      TOKENS,
    );
    expect(result.stats.count).toBe(1);
    expect(result.stats.totalUsd).toBe(5);
  });
});

describe('PAY_TEXT_KEY', () => {
  it('is the tapeid.pay ENS text record key', () => {
    expect(PAY_TEXT_KEY).toBe('tapeid.pay');
  });
});
