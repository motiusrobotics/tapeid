import Image from 'next/image';
import Link from 'next/link';
import { localized, type Locale } from '@/lib/locale';

/**
 * The share strip, on a claim success and on a name page: the passport image
 * this site renders from chain facts (`/name/<label>/card.png`), a download
 * link, and one click into an X post.
 *
 * The post carries the name page URL, and that page's `og:image` is the same
 * passport image — so the preview on X is the passport, generated from the
 * chain, not a marketing asset.
 */
export function SharePass({
  label,
  fullName,
  genesis,
  siteUrl,
  hasCard = false,
  circuitCount = 0,
  chainName = 'TapeID testnet',
  locale = 'en',
}: {
  label: string;
  fullName: string;
  genesis?: number | null;
  siteUrl: string;
  hasCard?: boolean;
  circuitCount?: number;
  chainName?: string;
  locale?: Locale;
}) {
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  const encoded = encodeURIComponent(label);
  const image = `/name/${encoded}/card.png`;
  const page = `${siteUrl.replace(/\/$/, '')}/name/${encoded}`;
  const genesisLine =
    genesis === null || genesis === undefined
      ? ''
      : locale === 'zh'
        ? `\n创世封面 #${String(genesis).padStart(4, '0')}。`
        : `\nGenesis cover #${String(genesis).padStart(4, '0')}.`;
  const text = hasCard
    ? locale === 'zh'
      ? `给 AI 一个别人能查、但它不能偷偷改的身份。\n${fullName} 已在 ${chainName} 上发布：一份公开身份卡 + ${circuitCount} 张可验证规则电路。不是截图，是链上记录。${genesisLine}`
      : `An AI identity anyone can read — and it cannot quietly rewrite.\n${fullName} is live on ${chainName}: one public identity card + ${circuitCount} verifiable rule circuit${circuitCount === 1 ? '' : 's'}. The record is on chain, not a screenshot.${genesisLine}`
    : locale === 'zh'
      ? `给 AI 一个别人能查、但它不能偷偷改的身份。\n${fullName} 已在 ${chainName} 上注册。名字和所有权先上链；身份卡与规则电路接下来发布。${genesisLine}`
      : `An AI identity anyone can read — and it cannot quietly rewrite.\n${fullName} is registered on ${chainName}. The name and ownership are on chain; the identity card and rule circuits are next.${genesisLine}`;
  const intent = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(page)}`;

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
      <Image
        src={image}
        alt={tr(`Passport image for ${fullName}`, `${fullName} 通行证图片`)}
        width={132}
        height={132}
        style={{ borderRadius: 10, border: '1px solid var(--line)', transition: 'transform .3s cubic-bezier(.22,1,.36,1)' }}
        className="share-pass-image"
        unoptimized
      />
      <div>
        <div className="record-sample-label" style={{ color: 'var(--ink-3)' }}>
          {tr('Share this pass', '分享通行证')}
        </div>
        <p className="body-2" style={{ fontSize: 14, margin: '6px 0 10px', maxWidth: '30em' }}>
          {tr(
            'The image is rendered from the chain at the moment you open it. Posting the link shows the same passport as the preview.',
            '图片在你打开页面时根据链上数据实时生成。分享链接时，预览图就是同一张通行证。',
          )}
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <a className="btn btn-sm" href={image} download={`tapeid-${label}.png`}>
            {tr('Download the image', '下载图片')}
          </a>
          <a className="btn btn-sm btn-primary" href={intent} target="_blank" rel="noreferrer">
            {tr('Post to X', '发布到 X')}
          </a>
          <Link className="btn btn-sm" href={`/name/${encoded}`}>
            {tr('Open the name page', '打开名字页面')}
          </Link>
        </div>
      </div>
    </div>
  );
}
