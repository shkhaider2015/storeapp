/**
 * Server-side configuration, validated when the server starts (instrumentation.ts) so a
 * bad value fails fast. The web app holds no secrets: credentials live in the API.
 */
export interface ServerEnv {
  /** API origin the web server calls and proxies /api/v1 to, e.g. http://api:3001. */
  apiInternalUrl: string;
}

let cached: ServerEnv | undefined;

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const raw = process.env.API_INTERNAL_URL ?? 'http://localhost:3001';
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`API_INTERNAL_URL must be an absolute http(s) URL, got "${raw}"`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`API_INTERNAL_URL must use http or https, got "${url.protocol}"`);
  }
  cached = { apiInternalUrl: url.origin };
  return cached;
}
