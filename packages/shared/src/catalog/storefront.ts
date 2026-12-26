/** Storefront listing rules shared by the API and the web (docs/05-api.md "Storefront"). */

export const ProductSort = {
  /** Best match first; only with a search text. */
  RELEVANCE: 'relevance',
  NEWEST: 'newest',
  PRICE_ASC: 'price_asc',
  PRICE_DESC: 'price_desc',
} as const;
export type ProductSort = (typeof ProductSort)[keyof typeof ProductSort];

export interface NumberRange {
  /** Null = no lower limit. */
  min: number | null;
  /** Null = no upper limit. */
  max: number | null;
}

const RANGE = /^(\d+(?:\.\d+)?)?-(\d+(?:\.\d+)?)?$/;

/** `50-100`, `50-` or `-100`; null for anything else. */
export function parseNumberRange(text: string): NumberRange | null {
  const match = RANGE.exec(text.trim());
  if (!match || (match[1] === undefined && match[2] === undefined)) return null;
  const min = match[1] === undefined ? null : Number(match[1]);
  const max = match[2] === undefined ? null : Number(match[2]);
  return min !== null && max !== null && min > max ? null : { min, max };
}

export function formatNumberRange({ min, max }: NumberRange): string {
  return `${min ?? ''}-${max ?? ''}`;
}

/** The number behind the code of a NUMBER value: `2_5` → 2.5 (see `numericValueIdentity`). */
export function numberFromValueCode(code: string): number | null {
  return /^\d+(_\d+)?$/.test(code) ? Number(code.replace('_', '.')) : null;
}

/**
 * Tags of the web's cached data. The API's `revalidate` job sends the ones a change makes
 * stale to `POST /api/revalidate` on the web (docs/01-architecture.md §7).
 */
export const WebCacheTag = {
  SETTINGS: 'settings',
  /** The category tree, attribute names and anything built from them. */
  CATEGORIES: 'categories',
  /** Product listings and product pages. */
  PRODUCTS: 'products',
} as const;
export type WebCacheTag = (typeof WebCacheTag)[keyof typeof WebCacheTag];

export function isWebCacheTag(tag: unknown): tag is WebCacheTag {
  return (Object.values(WebCacheTag) as unknown[]).includes(tag);
}

/**
 * Header carrying INTERNAL_API_SECRET between our own servers: web → API (reads without the
 * per-IP limit) and worker → web (cache refresh).
 */
export const INTERNAL_KEY_HEADER = 'x-internal-key';
