import { PackageMarket } from '@/components/PackageMarket';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteHeader } from '@/components/SiteHeader';
import { fetchConfig } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';
import { localized } from '@/lib/locale';
import type { Metadata } from 'next';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  return locale === 'zh'
    ? {
        title: 'TapeID 身份包市场',
        description: '整包买卖 TapeID 名字与全部挂载电路，一次原子转让。',
      }
    : {
        title: 'Identity package market',
        description: 'Buy or sell a TapeID name and every attached circuit in one atomic transfer.',
      };
}

export default async function MarketPage() {
  const [config, locale] = await Promise.all([fetchConfig(), getLocale()]);
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">{tr('Identity package market', '身份包市场')}</h1>
          <p className="body-2" style={{ fontSize: 16 }}>
            {tr(
              'The listing is one package: the name and every attached Circuit NFT transfer together in a single transaction. If one transfer fails, nothing moves.',
              '挂单的是整个身份包：名字和所有挂载的 Circuit NFT 会在一笔交易中一起转让。任何一步失败，都不会发生转移。',
            )}
          </p>
          <PackageMarket config={config} locale={locale} />
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
