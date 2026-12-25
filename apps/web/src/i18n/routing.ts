import { DEFAULT_LOCALE, LOCALES } from '@storeapp/shared';
import { defineRouting } from 'next-intl/routing';

/**
 * Always-prefixed URLs (`/en/…`, `/ur/…`); `/` redirects by the NEXT_LOCALE cookie, then
 * Accept-Language, then English (docs/10 §6).
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: 'always',
  localeCookie: { name: 'NEXT_LOCALE', sameSite: 'lax', maxAge: 365 * 24 * 60 * 60 },
  // hreflang links are added per page with the shared SEO helpers (Phase 8).
  alternateLinks: false,
});
