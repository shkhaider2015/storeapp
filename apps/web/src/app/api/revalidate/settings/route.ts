import { Permission } from '@storeapp/shared';
import { revalidateTag } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { CSRF_COOKIE, CSRF_HEADER } from '@/lib/admin-paths';
import { serverEnv } from '@/lib/env';
import { SETTINGS_TAG } from '@/lib/settings/public-settings';

const empty = (status: number) => new NextResponse(null, { status });

/**
 * Drops this server's cached store settings after staff save the brand or theme, so the
 * next render uses them. Staff only: the access cookie (path /api) comes along and the API
 * confirms the session holds `settings.store`. Double-submit CSRF like the API.
 */
export async function POST(request: NextRequest) {
  const csrf = request.cookies.get(CSRF_COOKIE)?.value;
  if (!csrf || request.headers.get(CSRF_HEADER) !== csrf) return empty(403);

  const forwardedFor = request.headers.get('x-forwarded-for');
  const res = await fetch(`${serverEnv().apiInternalUrl}/api/v1/auth/staff/me`, {
    headers: {
      cookie: request.headers.get('cookie') ?? '',
      ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}),
    },
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res) return empty(502);
  if (!res.ok) return empty(res.status === 401 || res.status === 403 ? res.status : 502);

  const body = (await res.json()) as { data?: { permissions?: string[] } };
  if (!body.data?.permissions?.includes(Permission.SETTINGS_STORE)) return empty(403);

  revalidateTag(SETTINGS_TAG, { expire: 0 });
  return empty(204);
}
