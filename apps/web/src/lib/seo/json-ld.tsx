import { type Locale, paisaToRupeeInput } from '@storeapp/shared';
import { localName, localText } from '@/features/catalog/localized';
import { categoryPath, productPath } from '@/features/storefront/store-paths';
import { type StoreCategoryLink, type StoreProduct } from '@/features/storefront/types';
import { absoluteUrl } from './alternates';

export type JsonLdData = Record<string, unknown>;

const CURRENCY = 'PKR';
const availability = (inStock: boolean) =>
  `https://schema.org/${inStock ? 'InStock' : 'OutOfStock'}`;

/** schema.org Product, in the page's language. */
export function productJsonLd(product: StoreProduct, locale: Locale, brand: string): JsonLdData {
  const url = absoluteUrl(locale, productPath(product.slug));
  const { variants } = product;
  const common = {
    priceCurrency: CURRENCY,
    availability: availability(product.inStock),
    url,
  };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: localName(product, locale),
    description:
      localText(product.shortDescriptionEn, product.shortDescriptionUr, locale) ??
      localText(product.descriptionEn, product.descriptionUr, locale) ??
      undefined,
    image: product.images.flatMap((image) => image.renditions.at(-1)?.jpegUrl ?? []),
    category: product.breadcrumbs.map((c) => localName(c, locale)).join(' > '),
    sku: variants.length === 1 ? variants[0]!.sku : undefined,
    offers:
      variants.length === 1
        ? {
            '@type': 'Offer',
            ...common,
            price: paisaToRupeeInput(product.minPrice),
            seller: { '@type': 'Organization', name: brand },
          }
        : {
            '@type': 'AggregateOffer',
            ...common,
            lowPrice: paisaToRupeeInput(product.minPrice),
            highPrice: paisaToRupeeInput(product.maxPrice),
            offerCount: variants.length,
          },
  };
}

/** The path to a page: the home page, its categories, then the page itself. */
export function breadcrumbJsonLd(
  home: string,
  categories: readonly StoreCategoryLink[],
  locale: Locale,
  current?: { name: string; path: string },
): JsonLdData {
  const steps = [
    { name: home, path: '' },
    ...categories.map((c) => ({ name: localName(c, locale), path: categoryPath(c.slug) })),
    ...(current ? [current] : []),
  ];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: steps.map(({ name, path }, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: absoluteUrl(locale, path),
    })),
  };
}

/** `<` escaped, so catalog text can't close the script element. */
export const serializeJsonLd = (data: JsonLdData) =>
  JSON.stringify(data).replaceAll('<', '\\u003c');

/** Structured data for search engines. */
export function JsonLd({ data }: { data: JsonLdData }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
