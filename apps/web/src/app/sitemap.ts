import { type Locale, LOCALES } from '@storeapp/shared';
import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { getSitemapSlugs } from '@/features/storefront/server';
import { categoryPath, productPath } from '@/features/storefront/store-paths';
import { absoluteUrl, languageAlternates } from '@/lib/seo/alternates';

/** Every public page in both languages, each naming the other (docs/10 §6). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built per request: the API isn't there during `next build`.
  await connection();
  const slugs = await getSitemapSlugs();
  const pages = [
    { path: '', updatedAt: undefined },
    ...(slugs?.categories ?? []).map((c) => ({ ...c, path: categoryPath(c.slug) })),
    ...(slugs?.products ?? []).map((p) => ({ ...p, path: productPath(p.slug) })),
  ];
  return pages.flatMap(({ path, updatedAt }) =>
    LOCALES.map((locale: Locale) => ({
      url: absoluteUrl(locale, path),
      lastModified: updatedAt,
      alternates: { languages: languageAlternates(path) },
    })),
  );
}
