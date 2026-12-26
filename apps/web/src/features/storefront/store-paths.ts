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
export const CHECKOUT_PATH = '/checkout';
/** The order page of whoever placed it: signed in, or in the same browser. */
export const orderPath = (orderNumber: string) => `/order/${encodeURIComponent(orderNumber)}`;
export const ACCOUNT_ORDERS_PATH = '/account/orders';
export const accountOrderPath = (orderNumber: string) =>
  `${ACCOUNT_ORDERS_PATH}/${encodeURIComponent(orderNumber)}`;
export const TRACK_PATH = '/track';
/** Anybody with the link may open it; it shows masked data only. */
export const trackingPath = (token: string) => `${TRACK_PATH}/${encodeURIComponent(token)}`;
