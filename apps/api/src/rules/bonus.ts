import type { Address } from 'viem';
import type { BilingualText, Invitation, TapeidConfig } from '@tapeid/core';
import { checkCertificate, type TapeoutReader } from '@tapeid/circuit';
import type { CertificateBonusRepo } from '../deps.js';

/**
 * The Genesis offer: tape out a rule certificate, get one short name free.
 *
 * A certificate here means a circuit on the configured TapeID processor whose
 * bytes are the spending-guard circuit, whose answers match, and whose NFT is
 * held by the wallet claiming the name. Each circuit is worth one name, ever;
 * the offer closes after `cap` names.
 *
 * The result is shaped as an invitation, so the claim route's existing short
 * name rules (D17) apply unchanged; the spend is recorded per circuit, not per
 * wallet, so it never uses up a person's ordinary invitation.
 */
export type BonusDecision =
  | { ok: true; invitation: Invitation; processor: string; circuitId: string }
  | { ok: false; code: string; status: 403 | 409 | 503; summary: BilingualText; message: string };

const CHECK_TTL_MS = 10 * 60 * 1000;

export function createBonusChecker(input: {
  config: TapeidConfig;
  reader: TapeoutReader | undefined;
  repo: CertificateBonusRepo;
}) {
  const { config, reader, repo } = input;
  const offer = config.pricing.certificateBonus;
  const processor = config.chains.tapeout?.processor ?? '';
  const cache = new Map<string, { at: number; ok: boolean; problems: string[] }>();

  const fail = (code: string, status: 403 | 409 | 503, en: string, zh: string): BonusDecision => ({
    ok: false,
    code,
    status,
    summary: { en, zh },
    message: en,
  });

  return {
    /** Whether the offer is configured and live at all. */
    open(): boolean {
      return Boolean(offer?.enabled && processor && reader);
    },

    units(): number {
      return offer?.units ?? 4;
    },

    async stats(): Promise<{ given: number; cap: number }> {
      return { given: await repo.count(), cap: offer?.cap ?? 0 };
    },

    async decide(owner: Address, circuitId: string): Promise<BonusDecision> {
      if (!offer?.enabled || !processor || !reader) {
        return fail('BONUS_CLOSED', 503, 'The certificate offer is not open.', '证书送名字的活动还没开放。');
      }
      if (!/^[0-9]{1,30}$/.test(circuitId)) {
        return fail('CERTIFICATE_INVALID', 403, 'That is not a circuit id.', '电路编号格式不对。');
      }
      const used = await repo.findByCircuit(processor, circuitId);
      if (used) {
        return fail(
          'CERTIFICATE_USED',
          409,
          `Circuit #${circuitId} has already been used for ${used.claimedLabel}; one certificate is worth one name.`,
          `电路 #${circuitId} 已经换过名字 ${used.claimedLabel}，一张证书只能换一个名字。`,
        );
      }
      if ((await repo.count()) >= offer.cap) {
        return fail('BONUS_CLOSED', 403, `All ${offer.cap} Genesis names have been given.`, `前 ${offer.cap} 个名字已经送完了。`);
      }

      const key = `${circuitId}:${owner.toLowerCase()}`;
      let cached = cache.get(key);
      if (!cached || Date.now() - cached.at > CHECK_TTL_MS) {
        try {
          const check = await checkCertificate(reader, { processor, circuitId, expectedOwner: owner });
          cached = { at: Date.now(), ok: check.ok && check.ownerMatches === true, problems: check.problems };
          cache.set(key, cached);
        } catch (error) {
          return fail(
            'CHAIN_UNAVAILABLE',
            503,
            `The certificate could not be read from the chain: ${error instanceof Error ? error.message : String(error)}`,
            '链上暂时读不到这张证书，稍后再试。',
          );
        }
      }
      if (!cached.ok) {
        return fail(
          'CERTIFICATE_INVALID',
          403,
          `Circuit #${circuitId} is not a spending-rule certificate held by this wallet${cached.problems.length ? `: ${cached.problems.join('; ')}` : ''}.`,
          `电路 #${circuitId} 不是这个钱包持有的规则证书。`,
        );
      }
      return {
        ok: true,
        processor,
        circuitId,
        invitation: {
          wallet: owner,
          issuedBy: 'rule-certificate',
          note: `${offer.label ?? 'Genesis'} name for circuit #${circuitId}`,
          claimedAt: null,
        },
      };
    },

    async record(input: { processor: string; circuitId: string; owner: Address; label: string; txHash: `0x${string}` | null; at: Date }) {
      await repo.markClaimed({
        processor: input.processor,
        circuitId: input.circuitId,
        wallet: input.owner,
        claimedLabel: input.label,
        txHash: input.txHash,
        claimedAt: input.at,
      });
    },
  };
}

export type BonusChecker = ReturnType<typeof createBonusChecker>;
