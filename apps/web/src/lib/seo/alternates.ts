import { DEFAULT_LOCALE, type Locale, LOCALES } from '@storeapp/shared';
import { type Metadata } from 'next';
import { serverEnv } from '../env';

/** hreflang and Open Graph names of our languages (docs/10 §6). */
const HREFLANG: Record<Locale, string> = { en: 'en-PK', ur: 'ur-PK' };
const OG_LOCALE: Record<Locale, string> = { en: 'en_PK', ur: 'ur_PK' };

/** The public address of a page: `path` is without the locale, '' for the home page. */
export function absoluteUrl(locale: Locale, path: string): string {
  return `${serverEnv().webBaseUrl}/${locale}${path}`;
}

/** The same page in every language, by hreflang. */
export function languageAlternates(path: string): Record<string, string> {
  return {
    ...Object.fromEntries(LOCALES.map((l) => [HREFLANG[l], absoluteUrl(l, path)])),
    'x-default': absoluteUrl(DEFAULT_LOCALE, path),
  };
}

/** Canonical link, hreflang links and Open Graph for a public page. */
export function pageMetadata({
  locale,
  path,
  title,
  description,
  siteName,
  images,
}: {
  locale: Locale;
  path: string;
  title: string;
  description?: string;
  siteName: string;
  images?: { url: string; width: number; height: number; alt: string }[];
}): Metadata {
  const url = absoluteUrl(locale, path);
  return {
    title,
    description,
    alternates: { canonical: url, languages: languageAlternates(path) },
    openGraph: {
      type: 'website',
      title,
      description,
      url,
      siteName,
      images,
      locale: OG_LOCALE[locale],
      alternateLocale: LOCALES.filter((l) => l !== locale).map((l) => OG_LOCALE[l]),
    },
  };
}
