import { describe, expect, it } from 'vitest';

import { ANCHOR_LEDGER } from '../lib/anchorLedger';

describe('the TapeID anchor ledger', () => {
  it('does not inherit source-project transactions or deployment receipts', () => {
    expect(ANCHOR_LEDGER).toEqual([]);
  });
});
