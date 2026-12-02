import { MyNames } from '@/components/MyNames';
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
        title: '我的 TapeID 名字',
        description: '当前钱包持有的名字、身份卡和所有者工具。',
      }
    : {
        title: 'My names',
        description: 'The names this wallet holds, their cards, and the tools that only the owner can use.',
      };
}

export default async function MyNamesPage() {
  const [config, locale] = await Promise.all([fetchConfig(), getLocale()]);
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} expectedChainIds={[config.chain.chainId]} />
        <main className="narrow">
          <h1 className="h2">{tr('My names', '我的名字')}</h1>
          <MyNames explorer={config.chain.explorer} locale={locale} />
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
