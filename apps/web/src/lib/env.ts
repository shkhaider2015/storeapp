/**
 * Server-side configuration, validated when the server starts (instrumentation.ts) so a
 * bad value fails fast. Provider credentials live in the API; the only secret here is the
 * one the two servers share.
 */
export interface ServerEnv {
  /** API origin the web server calls and proxies /api/v1 to, e.g. http://api:3001. */
  apiInternalUrl: string;
  /** Public origin of this site, for canonical links, hreflang and the sitemap. */
  webBaseUrl: string;
  /** Shared with the API (CLAUDE.md rule 10). Null: rate-limited reads, no cache refresh. */
  internalApiSecret: string | null;
}

const SECRET_MIN = 32;

let cached: ServerEnv | undefined;

function origin(name: string, fallback: string): string {
  const raw = process.env[name] || fallback;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${name} must be an absolute http(s) URL, got "${raw}"`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${name} must use http or https, got "${url.protocol}"`);
  }
  return url.origin;
}

export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const secret = process.env.INTERNAL_API_SECRET || null;
  if (secret && secret.length < SECRET_MIN) {
    throw new Error(`INTERNAL_API_SECRET must have at least ${SECRET_MIN} characters`);
  }
  cached = {
    apiInternalUrl: origin('API_INTERNAL_URL', 'http://localhost:3001'),
    webBaseUrl: origin('WEB_BASE_URL', 'http://localhost:3000'),
    internalApiSecret: secret,
  };
  return cached;
}
