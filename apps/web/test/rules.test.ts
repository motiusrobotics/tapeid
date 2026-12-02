import { describe, expect, it } from 'vitest';
import type { Hex } from 'viem';
import { circuitIdFromLogs } from '../lib/rules';
import { buildCard, draftFromPublished } from '../lib/cardDraft';

const PROCESSOR = '0x6Ac12D578e29D340f178E18eB2C297C7915E011C';
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' as Hex;
const pad = (v: string) => `0x${v.replace(/^0x/, '').padStart(64, '0')}` as Hex;

describe('reading the circuit id from a tape-out receipt', () => {
  it('takes the NFT minted by the processor to the wallet', () => {
    const logs = [
      { address: '0x09fd3719f7de0e6fb399279fcc890b205895b942', topics: [pad('c3d5'), pad('1'), pad('2'), pad('3')] },
      { address: PROCESSOR.toLowerCase(), topics: [TRANSFER, pad('0'), pad('3f665386b41fa15c5cccee983050a236e6a10108'), pad('1a')] },
    ];
    expect(circuitIdFromLogs(PROCESSOR, logs)).toBe('26');
  });

  it('ignores transfers that are not mints, and other contracts', () => {
    expect(circuitIdFromLogs(PROCESSOR, [{ address: PROCESSOR, topics: [TRANSFER, pad('5'), pad('6'), pad('1')] }])).toBeNull();
    expect(circuitIdFromLogs(PROCESSOR, [{ address: '0x0000000000000000000000000000000000000001', topics: [TRANSFER, pad('0'), pad('6'), pad('1')] }])).toBeNull();
  });
});

describe('the card keeps its rule certificate', () => {
  const rules = {
    template: 'agent-spend' as const,
    chainId: 56,
    processor: PROCESSOR.toLowerCase(),
    circuitId: '26',
    unitUsd: 10,
    dailyBudgetUsd: 100,
    payees: [],
  };

  it('carries a published certificate into the next version of the card', () => {
    const draft = draftFromPublished({ description: 'x', image: 'ipfs://a', rules }, 'atlas');
    const built = buildCard(draft, { fullName: 'atlas.tapeid.eth' });
    expect(built.ok).toBe(true);
    expect(built.card?.tapeid?.rules).toEqual(rules);
  });

  it('drops it when the owner removes it', () => {
    const draft = { ...draftFromPublished({ description: 'x', image: 'ipfs://a', rules }, 'atlas'), rules: null };
    expect(buildCard(draft, { fullName: 'atlas.tapeid.eth' }).card?.tapeid?.rules).toBeUndefined();
  });
});
