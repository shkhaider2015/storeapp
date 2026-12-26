/** Storefront URLs, without the locale prefix (use with `Link` from i18n/navigation). */
export const categoryPath = (slug: string) => `/c/${slug}`;
export const productPath = (slug: string) => `/p/${slug}`;
/** Opens a product with one of its variants (by SKU) chosen. */
export const VARIANT_PARAM = 'variant';
export const variantPath = (slug: string, sku: string) =>
  `${productPath(slug)}?${new URLSearchParams({ [VARIANT_PARAM]: sku })}`;
export const CART_PATH = '/cart';
export const SEARCH_PATH = '/search';
export const searchPath = (q: string) => `${SEARCH_PATH}?${new URLSearchParams({ q })}`;
