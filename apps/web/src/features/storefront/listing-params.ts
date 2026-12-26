import {
  CatalogLimits,
  Limits,
  paisaToRupeeInput,
  parseRupeeInput,
  Patterns,
  ProductLimits,
  ProductSort,
  StorefrontLimits,
} from '@storeapp/shared';

/** What a listing page shows, as kept in its URL. */
export interface ListingParams {
  q: string | null;
  /** By attribute code: value codes joined by commas, or a range such as `50-100`. */
  filters: Record<string, string>;
  /** In paisa; the URL has rupees. */
  priceMin: number | null;
  priceMax: number | null;
  inStock: boolean;
  /** Null = the default order. */
  sort: ProductSort | null;
  page: number;
}

/** `searchParams` of a page. */
export type RawSearchParams = Record<string, string | string[] | undefined>;

export const NO_FILTERS = {
  filters: {},
  priceMin: null,
  priceMax: null,
  inStock: false,
  page: 1,
} as const satisfies Partial<ListingParams>;

const FILTER_PREFIX = 'f_';
const FILTER_TEXT_MAX = StorefrontLimits.FILTER_VALUES_MAX * (CatalogLimits.CODE_MAX + 1);

const one = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

function price(text: string | undefined): number | null {
  const paisa = parseRupeeInput(text ?? '');
  return paisa === null ? null : Math.min(paisa, ProductLimits.PRICE_MAX);
}

/**
 * Reads a listing's URL. Anyone can type anything there, so what the API would refuse is
 * left out instead of failing the page.
 */
export function parseListingParams(raw: RawSearchParams): ListingParams {
  const q = one(raw.q).slice(0, Limits.SEARCH_MAX).trim() || null;

  const filters = Object.keys(raw)
    .filter((key) => key.startsWith(FILTER_PREFIX))
    .map((key) => [key.slice(FILTER_PREFIX.length), one(raw[key])] as const)
    .filter(
      ([code, text]) =>
        Patterns.ATTRIBUTE_CODE.test(code) && text !== '' && text.length <= FILTER_TEXT_MAX,
    )
    .slice(0, StorefrontLimits.FILTERS_MAX);

  const [min, max] = one(raw.price).split('-');
  let priceMin = price(min);
  let priceMax = price(max);
  if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
    [priceMin, priceMax] = [priceMax, priceMin];
  }

  const sort = Object.values(ProductSort).find((s) => s === one(raw.sort)) ?? null;
  const page = /^\d{1,6}$/.test(one(raw.page)) ? Number(one(raw.page)) : 1;

  return {
    q,
    filters: Object.fromEntries(filters),
    priceMin,
    priceMax,
    inStock: one(raw.stock) === '1',
    sort: sort === ProductSort.RELEVANCE && !q ? null : sort,
    page: Math.min(Math.max(page, 1), StorefrontLimits.PAGE_MAX),
  };
}

/** The URL's query for `params`: `?f_color=navy&page=2`, or '' for the plain listing. */
export function listingSearch(params: ListingParams): string {
  const search = new URLSearchParams();
  if (params.q) search.set('q', params.q);
  for (const code of Object.keys(params.filters).sort()) {
    search.set(`${FILTER_PREFIX}${code}`, params.filters[code]!);
  }
  const { priceMin, priceMax } = params;
  if (priceMin !== null || priceMax !== null) {
    const rupees = (paisa: number | null) => (paisa === null ? '' : paisaToRupeeInput(paisa));
    search.set('price', `${rupees(priceMin)}-${rupees(priceMax)}`);
  }
  if (params.inStock) search.set('stock', '1');
  if (params.sort) search.set('sort', params.sort);
  if (params.page > 1) search.set('page', String(params.page));
  // Commas are allowed in a query and keep `f_color=navy,red` readable.
  const text = search.toString().replaceAll('%2C', ',');
  return text && `?${text}`;
}

/** The query of `GET /store/products` for `params`. */
export function listingApiQuery(params: ListingParams, category?: string): string {
  const query = new URLSearchParams();
  if (category) query.set('category', category);
  if (params.q) query.set('q', params.q);
  for (const code of Object.keys(params.filters).sort()) {
    query.set(`filters[${code}]`, params.filters[code]!);
  }
  if (params.priceMin !== null) query.set('priceMin', String(params.priceMin));
  if (params.priceMax !== null) query.set('priceMax', String(params.priceMax));
  if (params.inStock) query.set('inStock', 'true');
  if (params.sort) query.set('sort', params.sort);
  query.set('page', String(params.page));
  return query.toString();
}

export function isFiltered(params: ListingParams): boolean {
  return (
    Object.keys(params.filters).length > 0 ||
    params.priceMin !== null ||
    params.priceMax !== null ||
    params.inStock
  );
}

/** The value codes chosen for an attribute. */
export function chosenValues(params: ListingParams, code: string): string[] {
  return params.filters[code]?.split(',').filter(Boolean) ?? [];
}

/** Sets an attribute's filter ('' removes it) and goes back to the first page. */
export function withFilter(params: ListingParams, code: string, text: string): ListingParams {
  const { [code]: _old, ...others } = params.filters;
  return { ...params, page: 1, filters: text ? { ...others, [code]: text } : others };
}

/** Adds or removes one value of an attribute. */
export function toggleValue(params: ListingParams, code: string, value: string): ListingParams {
  const chosen = chosenValues(params, code);
  const next = chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value];
  return withFilter(params, code, next.sort().join(','));
}

/** The page links to show: first, last and the ones around `page`; null is a gap. */
export function pageLinks(page: number, pages: number): (number | null)[] {
  const shown = [1, page - 1, page, page + 1, pages].filter((p) => p >= 1 && p <= pages);
  const links: (number | null)[] = [];
  for (const p of [...new Set(shown)].sort((a, b) => a - b)) {
    const last = links.at(-1);
    if (last && p - last === 2) links.push(p - 1);
    else if (last && p - last > 2) links.push(null);
    links.push(p);
  }
  return links;
}
