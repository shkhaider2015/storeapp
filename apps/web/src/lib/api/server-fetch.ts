import { INTERNAL_KEY_HEADER, type WebCacheTag } from '@storeapp/shared';
import { serverEnv } from '../env';

const TIMEOUT_MS = 5000;
/** Cached data also expires by itself, in case a refresh from the API never arrives. */
const REVALIDATE_SECONDS = 600;

export interface ServerFetchOptions {
  /** Cache the answer until one of these tags is refreshed (POST /api/revalidate). */
  tags?: WebCacheTag[];
}

/**
 * Server components only: reads a public API endpoint. Null for 404; any other failure
 * throws. Without `tags` the answer is not cached here (the API has its own cache).
 */
export async function serverFetch<T>(
  path: string,
  { tags }: ServerFetchOptions = {},
): Promise<T | null> {
  const { apiInternalUrl, internalApiSecret } = serverEnv();
  const res = await fetch(`${apiInternalUrl}/api/v1${path}`, {
    headers: internalApiSecret ? { [INTERNAL_KEY_HEADER]: internalApiSecret } : {},
    signal: AbortSignal.timeout(TIMEOUT_MS),
    ...(tags ? { next: { revalidate: REVALIDATE_SECONDS, tags } } : { cache: 'no-store' }),
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET ${path.split('?')[0]} answered ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}
