import { type Locale } from '@storeapp/shared';

/** Readable cookie the API sets when a customer signs in, lasting as long as the session. */
export const CUSTOMER_CSRF_COOKIE = 'sa_customer_csrf';

interface CookieReader {
  has(name: string): boolean;
}

/** `/{locale}/login?next=…` for an account page requested without a session cookie. */
export function accountRedirect(
  pathname: string,
  search: string,
  cookies: CookieReader,
): string | null {
  const match = /^\/(en|ur)\/account(?:\/.*)?$/.exec(pathname);
  if (!match || cookies.has(CUSTOMER_CSRF_COOKIE)) return null;
  return customerLoginPath(match[1] as Locale, `${pathname}${search}`);
}

export function customerLoginPath(locale: Locale, next?: string): string {
  const base = `/${locale}/login`;
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

/** Pages that make no sense after signing in, and the admin, which has its own sign-in. */
const NOT_AFTER_SIGN_IN =
  /^\/(en|ur)\/(admin|login|register|forgot-password|reset-password|verify-email)(?:[/?#]|$)/;

/** Only store pages in the same language are accepted after signing in (no open redirect). */
export function safeStoreNext(locale: Locale, next: string | null | undefined): string {
  const fallback = `/${locale}/account`;
  if (!next || /[\\\s]/.test(next)) return fallback;
  const match = /^\/(en|ur)(?:[/?#]|$)/.exec(next);
  if (!match || match[1] !== locale || NOT_AFTER_SIGN_IN.test(next)) return fallback;
  return next;
}

/** Clears the readable session hint, so the proxy stops treating the browser as signed in. */
export function clearCustomerSessionHint(): void {
  document.cookie = `${CUSTOMER_CSRF_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}
