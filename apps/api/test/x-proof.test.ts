import { describe, expect, it } from 'vitest';
import { missingCampaignSignals, parseXPostUrl } from '../src/auth/x-proof.js';

describe('X free-claim proof', () => {
  it('accepts only public status URLs with an author handle', () => {
    expect(parseXPostUrl('https://x.com/TapeID/status/12345')).toEqual({
      ok: true,
      value: {
        url: 'https://x.com/TapeID/status/12345',
        postId: '12345',
        authorHandle: 'tapeid',
      },
    });
    expect(parseXPostUrl('https://x.com/i/status/12345').ok).toBe(false);
    expect(parseXPostUrl('https://example.com/tapeid/status/12345').ok).toBe(false);
  });

  it('requires the campaign hashtags, mentions and text', () => {
    expect(
      missingCampaignSignals('Claiming my TapeID identity. #TapeID @TapeOutWorld @XLayerOfficial', {
        hashtags: ['#TapeID'],
        mentions: ['@TapeOutWorld', '@XLayerOfficial'],
        text: ['TapeID'],
      }),
    ).toEqual([]);
    expect(
      missingCampaignSignals('Claiming my identity #TapeID', {
        hashtags: ['#TapeID'],
        mentions: ['@TapeOutWorld'],
        text: ['TapeID'],
      }),
    ).toEqual(['@TapeOutWorld']);
  });
});
