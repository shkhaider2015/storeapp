import '@/styles/globals.scss';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import { isLocale, LOCALE_DIRECTION } from '@storeapp/shared';
import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider } from 'next-intl';
import { Providers } from '@/components/common/providers';
import { routing } from '@/i18n/routing';
import { serverEnv } from '@/lib/env';
import { getSiteSettings } from '@/lib/settings/public-settings';
import { themeStylesheet } from '@/theme/css-vars';
import { fontVariables } from '@/theme/fonts';
import { parseThemeMode, THEME_COOKIE } from '@/theme/theme-cookie';

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<'/[locale]'>): Promise<Metadata> {
  const { locale } = await params;
  const settings = await getSiteSettings();
  const brand = isLocale(locale) ? settings.brandName[locale] : settings.brandName.en;
  return {
    metadataBase: new URL(serverEnv().webBaseUrl),
    title: { default: brand, template: `%s · ${brand}` },
  };
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

/**
 * Root layout: language, direction and theme are decided on the server (cookie + URL),
 * so the first paint is already correct. Both themes' CSS variables are inlined; Ant
 * Design's CSS-in-JS is collected by AntdRegistry and inlined too (docs/10 §5).
 */
export default async function LocaleLayout({ children, params }: LayoutProps<'/[locale]'>) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const [cookieStore, settings] = await Promise.all([cookies(), getSiteSettings()]);
  const themeMode = parseThemeMode(cookieStore.get(THEME_COOKIE)?.value);

  return (
    <html
      lang={locale}
      dir={LOCALE_DIRECTION[locale]}
      data-theme={themeMode}
      className={fontVariables}
    >
      <head>
        <style
          id="sa-theme"
          dangerouslySetInnerHTML={{ __html: themeStylesheet(settings.theme) }}
        />
      </head>
      <body>
        <AntdRegistry>
          <NextIntlClientProvider>
            <Providers
              settings={{ brandName: settings.brandName, theme: settings.theme, locale }}
              themeMode={themeMode}
            >
              {children}
            </Providers>
          </NextIntlClientProvider>
        </AntdRegistry>
      </body>
    </html>
  );
}
