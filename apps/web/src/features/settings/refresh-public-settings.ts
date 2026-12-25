import { CSRF_COOKIE, CSRF_HEADER } from '@/lib/admin-paths';
import { readCookie } from '@/lib/api/cookies';

/** Asks the web server to drop its cached store settings (app/api/revalidate/settings). */
export async function refreshPublicSettings(): Promise<boolean> {
  const csrf = readCookie(CSRF_COOKIE);
  const res = await fetch('/api/revalidate/settings', {
    method: 'POST',
    credentials: 'same-origin',
    headers: csrf ? { [CSRF_HEADER]: csrf } : {},
  }).catch(() => null);
  return Boolean(res?.ok);
}
