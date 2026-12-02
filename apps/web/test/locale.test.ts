import { describe, expect, it } from 'vitest';
import { localeHtmlLang, localized, normalizeLocale } from '../lib/locale.js';

describe('web locale', () => {
  it('accepts Chinese and safely falls back to English', () => {
    expect(normalizeLocale('zh')).toBe('zh');
    expect(normalizeLocale('en')).toBe('en');
    expect(normalizeLocale('fr')).toBe('en');
    expect(normalizeLocale(undefined)).toBe('en');
  });

  it('selects the matching localized string', () => {
    expect(localized('en', 'English', '中文')).toBe('English');
    expect(localized('zh', 'English', '中文')).toBe('中文');
  });

  it('sets the correct html language tag', () => {
    expect(localeHtmlLang('en')).toBe('en');
    expect(localeHtmlLang('zh')).toBe('zh-CN');
  });
});
