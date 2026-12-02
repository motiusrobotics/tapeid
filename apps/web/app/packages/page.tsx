import { PackageBuilder } from '@/components/PackageBuilder';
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
        title: '创建 TapeID 身份包',
        description: '选择一个名字和一张或多张规则电路，预留后原子铸造。',
      }
    : {
        title: 'Build an identity package',
        description: 'Choose a TapeID name and one or more TapeOut circuits, reserve them, and mint atomically.',
      };
}

export default async function PackagesPage({
  searchParams,
}: {
  searchParams: Promise<{ label?: string | string[] }>;
}) {
  const [config, locale] = await Promise.all([fetchConfig(), getLocale()]);
  const requestedLabel = (await searchParams).label;
  const initialLabel = typeof requestedLabel === 'string' ? requestedLabel.trim().toLowerCase() : '';
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  return (
    <div className="page">
      <div className="container">
        <SiteHeader config={config} />
        <main className="narrow">
          <h1 className="h2">{tr('Build an identity package', '创建身份包')}</h1>
          <p className="body-2" style={{ fontSize: 16 }}>
            {tr(
              'A package is one name plus one or more immutable circuits. You review the total before signing. If any part of the atomic mint fails, none of the package is created.',
              '一个身份包包含一个名字和一张或多张不可变电路。签名前你会看到完整价格；原子铸造中任何一步失败，整个身份包都不会创建。',
            )}
          </p>
          <PackageBuilder config={config} locale={locale} initialLabel={initialLabel} />
        </main>
        <SiteFooter config={config} />
      </div>
    </div>
  );
}
