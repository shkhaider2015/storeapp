import { isLocale } from '@storeapp/shared';
import { type NextRequest, NextResponse } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { routing } from './i18n/routing';
import { serverEnv } from './lib/env';
import { adminRedirect } from './lib/admin-paths';
import { accountRedirect } from './lib/customer-paths';

const handleI18nRouting = createIntlMiddleware(routing);

/**
 * Runs before every page and API request:
 * - `/api/v1/*` is proxied to the API, so the browser stays same-origin (no CORS, cookies
 *   scoped to /api). The target is read at runtime, not baked in at build time.
 * - Admin pages without a staff session cookie go to the staff sign-in page, and account
 *   pages without a customer one to the store's. This is only an optimistic check: the API
 *   decides.
 * - Everything else gets locale routing (`/` → `/en` or `/ur`).
 */
export function proxy(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith('/api/v1/')) {
    return NextResponse.rewrite(new URL(`${pathname}${search}`, serverEnv().apiInternalUrl));
  }
  const [, locale] = pathname.split('/');
  if (locale && isLocale(locale)) {
    const target =
      adminRedirect(pathname, search, request.cookies) ??
      accountRedirect(pathname, search, request.cookies);
    if (target) return NextResponse.redirect(new URL(target, request.url));
  }
  return handleI18nRouting(request);
}

export const config = {
  matcher: ['/api/v1/:path*', '/((?!api|_next|_vercel|.*\\..*).*)'],
};
