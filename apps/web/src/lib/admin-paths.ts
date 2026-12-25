import { type Locale } from '@storeapp/shared';

/** Readable cookie the API sets at sign-in, lasting as long as the staff session. */
export const CSRF_COOKIE = 'sa_csrf';
export const CSRF_HEADER = 'X-CSRF-Token';

/** Admin pages that work without a session. */
const PUBLIC_ADMIN_PAGES = new Set(['login', 'forgot-password', 'reset-password', 'accept-invite']);

interface CookieReader {
  has(name: string): boolean;
}

/** `/{locale}/admin/login?next=…` for an admin page requested without a session cookie. */
export function adminRedirect(
  pathname: string,
  search: string,
  cookies: CookieReader,
): string | null {
  const match = /^\/(en|ur)\/admin(?:\/([^/]+))?(?:\/.*)?$/.exec(pathname);
  if (!match) return null;
  const [, locale, page] = match;
  if (page && PUBLIC_ADMIN_PAGES.has(page)) return null;
  if (cookies.has(CSRF_COOKIE)) return null;
  return loginPath(locale as Locale, `${pathname}${search}`);
}

export function loginPath(locale: Locale, next?: string): string {
  const base = `/${locale}/admin/login`;
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}

/** `/{locale}/admin` itself or a path below it (not `/en/adminx`). */
const ADMIN_PATH = /^\/(en|ur)\/admin(?:[/?#]|$)/;
const LOGIN_PATH = /^\/(en|ur)\/admin\/login(?:[/?#]|$)/;

/** Only same-locale admin paths are accepted as a post-sign-in destination (no open redirect). */
export function safeAdminNext(locale: Locale, next: string | null | undefined): string {
  const fallback = `/${locale}/admin`;
  if (!next || /[\\\s]/.test(next)) return fallback;
  const match = ADMIN_PATH.exec(next);
  if (!match || match[1] !== locale || LOGIN_PATH.test(next)) return fallback;
  return next;
}

/** Clears the readable session hint, so the proxy stops treating the browser as signed in. */
export function clearSessionHint(): void {
  document.cookie = `${CSRF_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}
