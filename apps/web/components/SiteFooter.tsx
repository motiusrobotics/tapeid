import Link from 'next/link';
import type { PublicConfig } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';
import { localized } from '@/lib/locale';

export async function SiteFooter({ config }: { config: PublicConfig }) {
  const locale = await getLocale();
  const tr = (en: string, zh: string) => localized(locale, en, zh);
  return (
    <footer className="footer">
      <span>{localized(locale, config.legalDisclaimer.en, config.legalDisclaimer.zh ?? config.legalDisclaimer.en)}</span>
      <nav aria-label="Footer">
        <a href="https://x.com/TapeId_AI" target="_blank" rel="noreferrer">X</a>
        <a href="https://github.com/motiusrobotics/tapeid" target="_blank" rel="noreferrer">GitHub</a>
        <a href="https://t.me/tapeid_xyz" target="_blank" rel="noreferrer">Telegram</a>
        <a href={`mailto:${config.supportEmail}`}>{tr('Email', '邮箱')}</a>
        <Link href="/verify">{tr('Verify a record', '验证记录')}</Link>
        <Link href="/anchors">{tr('Anchored batches', '上链批次')}</Link>
        <Link href="/terms">{tr('Terms', '条款')}</Link>
        <Link href="/privacy">{tr('Privacy', '隐私')}</Link>
        <Link href="/docs">{tr('Docs', '文档')}</Link>
        <Link href="/skills">{tr('Agent skills', 'Agent 技能')}</Link>
        <Link href="/trust">{tr('Trust', '信任模型')}</Link>
      </nav>
    </footer>
  );
}
