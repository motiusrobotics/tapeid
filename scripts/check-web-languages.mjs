#!/usr/bin/env node
/**
 * Guard the bilingual web surface.
 *
 * The product used to be English-only. That assumption lived in several places
 * (the root language attribute, the API client, and this check). The site now
 * supports a persisted English/Chinese switch, so the useful invariant is no
 * longer "the web contains no CJK"; it is "the locale plumbing and both
 * language choices still exist".
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const read = (path) => readFileSync(resolve(root, path), 'utf8');

const locale = read('apps/web/lib/locale.ts');
const localeServer = read('apps/web/lib/locale-server.ts');
const layout = read('apps/web/app/layout.tsx');
const switcher = read('apps/web/components/LocaleSwitch.tsx');
const route = read('apps/web/app/api/locale/route.ts');
const packageBuilder = read('apps/web/components/PackageBuilder.tsx');

const checks = [
  [locale.includes("export type Locale = 'en' | 'zh'"), 'locale type exposes English and Chinese'],
  [locale.includes('localized('), 'localized copy helper exists'],
  [localeServer.includes('LOCALE_COOKIE'), 'server locale is read from the preference cookie'],
  [layout.includes('localeHtmlLang(locale)'), 'the html lang attribute follows the selected locale'],
  [switcher.includes('EN') && switcher.includes('中文'), 'both language choices are rendered'],
  [route.includes('response.cookies.set'), 'the language route persists the selection'],
  [packageBuilder.includes('template.title.zh'), 'the test package catalogue renders a Chinese title'],
];

const failed = checks.filter(([ok]) => !ok);
console.log('web bilingual check');
console.log(`  inspected ${checks.length} language invariants`);
for (const [ok, label] of checks) console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}`);
if (failed.length > 0) {
  console.error(`\n${failed.length} bilingual invariant(s) failed.`);
  process.exit(1);
}
