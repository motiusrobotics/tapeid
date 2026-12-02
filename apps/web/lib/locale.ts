export const LOCALE_COOKIE = 'tapeid_locale';

export type Locale = 'en' | 'zh';

export function normalizeLocale(value: string | null | undefined): Locale {
  return value === 'zh' ? 'zh' : 'en';
}

export function localized(locale: Locale, en: string, zh: string): string {
  return locale === 'zh' ? zh : en;
}

export function localeHtmlLang(locale: Locale): string {
  return locale === 'zh' ? 'zh-CN' : 'en';
}
