import type { Address } from 'viem';
import type { TapeidConfig } from '@tapeid/core';
import type { XActivationsRepo } from '../deps.js';
import {
  fetchXPostContent,
  missingCampaignSignals,
  normalizeXHandle,
  parseXPostUrl,
} from '../auth/x-proof.js';

export interface VerifiedSocialProof {
  xHandle: string;
  postId: string;
  postUrl: string;
}

export type SocialProofResult =
  | { ok: true; proof: VerifiedSocialProof }
  | {
      ok: false;
      status: 400 | 403 | 409 | 422 | 429 | 503;
      code: string;
      message: string;
    };

/**
 * Validate one free-claim X proof without reserving it. The caller reserves
 * before returning the registration challenge so concurrent requests cannot
 * reuse the same social proof.
 */
export async function checkFreeClaimSocialProof(input: {
  config: TapeidConfig;
  xActivations?: XActivationsRepo;
  verifiedXHandle: string | null;
  postUrl: string;
  wallet: Address;
  label: string;
  now: Date;
}): Promise<SocialProofResult> {
  const campaign = input.config.limits.sponsorship.xCampaign;
  if (!campaign?.enabled) {
    return {
      ok: false,
      status: 503,
      code: 'X_CAMPAIGN_CLOSED',
      message: 'The X campaign is not open.',
    };
  }
  if (!input.xActivations) {
    return {
      ok: false,
      status: 503,
      code: 'X_GATE_UNAVAILABLE',
      message: 'Social activation storage is unavailable.',
    };
  }
  if (!input.postUrl) {
    return {
      ok: false,
      status: 400,
      code: 'X_POST_REQUIRED',
      message: 'A public X post link is required.',
    };
  }

  const proof = await fetchXPostContent(input.postUrl);
  if (!proof.ok) {
    return {
      ok: false,
      status: 422,
      code: proof.code,
      message: proof.message,
    };
  }
  const proofHandle = normalizeXHandle(proof.post.authorHandle);
  if (input.verifiedXHandle && normalizeXHandle(input.verifiedXHandle) !== proofHandle) {
    return {
      ok: false,
      status: 403,
      code: 'X_AUTHOR_MISMATCH',
      message: `The post belongs to @${proof.post.authorHandle}, not @${input.verifiedXHandle}.`,
    };
  }
  const xHandle = normalizeXHandle(input.verifiedXHandle ?? proof.post.authorHandle);
  const officialPost = parseXPostUrl(campaign.officialPostUrl);
  if (!officialPost.ok) {
    return {
      ok: false,
      status: 503,
      code: 'X_CAMPAIGN_CLOSED',
      message: 'The official campaign post is not configured correctly.',
    };
  }
  if (!proof.post.quotedPostId) {
    return {
      ok: false,
      status: 422,
      code: 'X_QUOTE_REQUIRED',
      message: 'Quote the official TapeID campaign post before claiming.',
    };
  }
  if (proof.post.quotedPostId !== officialPost.value.postId) {
    return {
      ok: false,
      status: 422,
      code: 'X_WRONG_QUOTED_POST',
      message: 'That post quotes a different X post. Quote the official TapeID campaign post.',
    };
  }
  const missing = missingCampaignSignals(proof.post.text, {
    hashtags: campaign.requiredHashtags,
    mentions: campaign.requiredMentions,
    text: campaign.requiredText,
  });
  if (missing.length > 0) {
    return {
      ok: false,
      status: 422,
      code: 'X_POST_SIGNALS_MISSING',
      message: `The post is missing: ${missing.join(', ')}`,
    };
  }

  const startOfDay = new Date(input.now);
  startOfDay.setUTCHours(0, 0, 0, 0);
  const [total, today] = await Promise.all([
    input.xActivations.countComplete(),
    input.xActivations.countCompleteSince(startOfDay),
  ]);
  if (total >= campaign.maxClaimsTotal || today >= campaign.maxClaimsPerDay) {
    return {
      ok: false,
      status: 429,
      code: 'FREE_CLAIM_CAP_REACHED',
      message: 'The current free-claim campaign is full.',
    };
  }

  return {
    ok: true,
    proof: {
      xHandle,
      postId: proof.post.postId,
      postUrl: proof.post.url,
    },
  };
}
