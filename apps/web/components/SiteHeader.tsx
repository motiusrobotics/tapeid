import Link from 'next/link';
import type { PublicConfig } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';
import { localized } from '@/lib/locale';
import { BrandMark } from './BrandMark';
import { LocaleSwitch } from './LocaleSwitch';
import { WalletButton } from './WalletButton';

export async function SiteHeader({
  config,
  expectedChainIds,
}: {
  config: PublicConfig;
  /**
   * Which networks this page can be used from. Most of the site runs on the L2
   * that holds the names; the one-time setup page runs on Ethereum mainnet, and
   * the name page needs both — the card lives on the L2, the primary name on
   * mainnet. Anything else is a genuine mistake and gets a warning.
   */
  expectedChainIds?: number[];
}) {
  const locale = await getLocale();
  const live = config.chain.chainId === 196 && Boolean(config.registrar);
  const tr = (en: string, zh: string) => localized(locale, en, zh);

  return (
    <header className="header">
      <Link href="/#top" className="brand">
        <BrandMark />
        <span className="brand-name">{config.productName}</span>
      </Link>
      <nav className="nav" aria-label="Main">
        {live ? (
          <Link className="network-pill nav-keep" href="/packages">
            <span className="network-dot" aria-hidden="true" />
            {tr('X Layer mainnet', 'X Layer 主网')}
          </Link>
        ) : null}
        <Link href="/#how">{tr('How it works', '如何运作')}</Link>
        <Link href="/#use-cases">{tr('Use cases', '应用场景')}</Link>
        <Link href="/#pricing">{tr('Pricing', '价格')}</Link>
        <Link href="/packages">{tr('Build a package', '创建身份包')}</Link>
        <Link href="/market">{tr('Market', '市场')}</Link>
        <Link href="/rules">{tr('Rules', '规则')}</Link>
        <Link href="/skills">{tr('Skills', '技能')}</Link>
        <Link href="/docs">{tr('Docs', '文档')}</Link>
        <Link href="/trust">{tr('Trust', '信任模型')}</Link>
        <Link href="/my">{tr('My names', '我的名字')}</Link>
        <Link className="btn btn-sm btn-primary" href="/claim">
          {live ? tr('Claim free', '免费领取') : tr('Claim a name', '领取名字')}
        </Link>
        <LocaleSwitch locale={locale} />
        {/* Wallet connect stays available but not first: most visitors arrive
            without a wallet, and the nav should not imply they need one. */}
        <WalletButton locale={locale} expectedChainIds={expectedChainIds ?? [config.chain.chainId]} />
      </nav>
    </header>
  );
}
