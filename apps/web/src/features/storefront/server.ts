import { Patterns, WebCacheTag } from '@storeapp/shared';
import { cache } from 'react';
import { serverFetch } from '@/lib/api/server-fetch';
import { isFiltered, listingApiQuery, type ListingParams } from './listing-params';
import {
  type SitemapSlugs,
  type StoreCategory,
  type StoreCategoryDetail,
  type StoreProduct,
  type StoreProductCard,
  type StoreProductList,
} from './types';

/** Server components only: the published catalog. Each read happens once per request. */

/** Everything here shows names from the category tree or attributes. */
const { CATEGORIES, PRODUCTS } = WebCacheTag;

export const getCategories = cache(
  async (): Promise<StoreCategory[]> =>
    (await serverFetch<StoreCategory[]>('/store/categories', { tags: [CATEGORIES] })) ?? [],
);

export const getCategory = cache(async (slug: string): Promise<StoreCategoryDetail | null> => {
  if (!Patterns.SLUG.test(slug)) return null;
  return serverFetch(`/store/categories/${slug}`, { tags: [CATEGORIES] });
});

export const getProduct = cache(async (slug: string): Promise<StoreProduct | null> => {
  if (!Patterns.SLUG.test(slug)) return null;
  return serverFetch(`/store/products/${slug}`, { tags: [PRODUCTS, CATEGORIES] });
});

const getListingByQuery = cache((query: string, cached: boolean) =>
  serverFetch<StoreProductList>(
    `/store/products?${query}`,
    cached ? { tags: [PRODUCTS, CATEGORIES] } : {},
  ),
);

/**
 * A page of products. Only plain category pages are cached here: searches and filters have
 * endless combinations, and the API caches those for a few minutes itself.
 */
export function getListing(
  params: ListingParams,
  category?: string,
): Promise<StoreProductList | null> {
  return getListingByQuery(listingApiQuery(params, category), !params.q && !isFiltered(params));
}

const HOME_PRODUCTS = 8;

async function homeProducts(query: Record<string, string>): Promise<StoreProductCard[]> {
  const search = new URLSearchParams({ ...query, pageSize: String(HOME_PRODUCTS) });
  const list = await serverFetch<StoreProductList>(`/store/products?${search}`, {
    tags: [PRODUCTS, CATEGORIES],
  });
  return list?.items ?? [];
}

export const getFeaturedProducts = () => homeProducts({ featured: 'true' });
export const getNewProducts = () => homeProducts({});

export const getSitemapSlugs = () =>
  serverFetch<SitemapSlugs>('/store/sitemap', { tags: [PRODUCTS, CATEGORIES] });
