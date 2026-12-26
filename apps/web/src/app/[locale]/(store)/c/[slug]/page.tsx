import { type Locale } from '@storeapp/shared';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Breadcrumbs } from '@/components/store/breadcrumbs';
import { CategoryTiles } from '@/components/store/category-tiles';
import { ProductListing } from '@/components/store/product-listing';
import { localName, localText } from '@/features/catalog/localized';
import { isFiltered, parseListingParams } from '@/features/storefront/listing-params';
import { getCategory, getListing } from '@/features/storefront/server';
import { categoryPath } from '@/features/storefront/store-paths';
import { pageMetadata } from '@/lib/seo/alternates';
import { breadcrumbJsonLd, JsonLd } from '@/lib/seo/json-ld';
import { getSiteSettings } from '@/lib/settings/public-settings';
import styles from '../../listing.module.scss';

type Props = PageProps<'/[locale]/c/[slug]'>;

/** The search text belongs to /search, not to a category. */
async function read({ params, searchParams }: Props) {
  const { locale, slug } = await params;
  const listing = { ...parseListingParams(await searchParams), q: null };
  return { locale: locale as Locale, slug, listing };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { locale, slug, listing } = await read(props);
  const [category, settings] = await Promise.all([getCategory(slug), getSiteSettings()]);
  if (!category) return {};
  const metadata = pageMetadata({
    locale,
    // Another order is the same page; another page number is not.
    path: `${categoryPath(slug)}${listing.page > 1 ? `?page=${listing.page}` : ''}`,
    title:
      localText(category.seoTitleEn, category.seoTitleUr, locale) ?? localName(category, locale),
    description:
      localText(category.seoDescriptionEn, category.seoDescriptionUr, locale) ??
      localText(category.descriptionEn, category.descriptionUr, locale) ??
      undefined,
    siteName: settings.brandName[locale],
  });
  // Filters have endless combinations: search engines get the products from the plain pages.
  return isFiltered(listing)
    ? { ...metadata, alternates: undefined, robots: { index: false, follow: true } }
    : metadata;
}

/** A category: its subcategories, then products of its whole branch with filters. */
export default async function CategoryPage(props: Props) {
  const { locale, slug, listing } = await read(props);
  const [category, list, t] = await Promise.all([
    getCategory(slug),
    getListing(listing, slug),
    getTranslations('store'),
  ]);
  if (!category || !list) notFound();
  // A page past the end.
  if (!list.items.length && listing.page > 1) notFound();

  const name = localName(category, locale);
  const description = localText(category.descriptionEn, category.descriptionUr, locale);
  return (
    <>
      <JsonLd
        data={breadcrumbJsonLd(t('breadcrumbs.home'), [...category.ancestors, category], locale)}
      />
      <Breadcrumbs categories={category.ancestors} current={name} />
      <h1 className={styles.title}>{name}</h1>
      {description ? <p className={styles.lead}>{description}</p> : null}
      {category.children.length ? (
        <div className={styles.children}>
          <CategoryTiles categories={category.children} label={t('listing.subcategories')} />
        </div>
      ) : null}
      <ProductListing path={categoryPath(slug)} params={listing} list={list} />
    </>
  );
}
