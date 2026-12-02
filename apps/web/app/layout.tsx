import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { PrivyGate } from '@/components/PrivyGate';
import { WalletProvider } from '@/components/WalletProvider';
import { fetchConfig } from '@/lib/api';
import { getLocale } from '@/lib/locale-server';
import { localeHtmlLang, localized } from '@/lib/locale';

// Local font files: the build never needs to download fonts.
const mono = localFont({
  src: [
    { path: '../public/fonts/jetbrains-mono-400.ttf', weight: '400', style: 'normal' },
    { path: '../public/fonts/jetbrains-mono-700.ttf', weight: '700', style: 'normal' },
  ],
  variable: '--font-mono',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  const [config, locale] = await Promise.all([fetchConfig(), getLocale()]);
  const title = localized(
    locale,
    `${config.productName} — A wallet gives AI hands. TapeID gives it limits.`,
    `${config.productName} — 钱包给 AI 一双手，TapeID 给它底线。`,
  );
  const description = localized(locale, config.tagline.en, config.tagline.zh ?? config.tagline.en);
  return {
    title,
    description,
    metadataBase: new URL(config.siteUrl),
    openGraph: {
      title,
      description,
      url: config.siteUrl,
      type: 'website',
      images: [{ url: '/og.png', width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: ['/og.png'],
    },
  };
}

export const viewport: Viewport = {
  themeColor: '#f2f3ef',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={localeHtmlLang(locale)} className={mono.variable}>
      <body>
        {/* Signs JavaScript in before anything paints, so scroll-reveal CSS
            only hides content on pages that can also show it again. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(!matchMedia('(prefers-reduced-motion: reduce)').matches)document.documentElement.classList.add('motion')}catch(e){}",
          }}
        />
        <PrivyGate>
          <WalletProvider>{children}</WalletProvider>
        </PrivyGate>
      </body>
    </html>
  );
}
