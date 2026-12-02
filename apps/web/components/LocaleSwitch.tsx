'use client';

import type { Locale } from '@/lib/locale';

export function LocaleSwitch({ locale }: { locale: Locale }) {
  function select(next: Locale) {
    const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    window.location.assign(`/api/locale?lang=${next}&next=${encodeURIComponent(current)}`);
  }

  return (
    <span className="locale-switch" aria-label={locale === 'zh' ? '选择语言' : 'Choose language'}>
      <button
        type="button"
        className={locale === 'en' ? 'active' : ''}
        aria-pressed={locale === 'en'}
        onClick={() => select('en')}
      >
        EN
      </button>
      <button
        type="button"
        className={locale === 'zh' ? 'active' : ''}
        aria-pressed={locale === 'zh'}
        onClick={() => select('zh')}
      >
        中文
      </button>
    </span>
  );
}
