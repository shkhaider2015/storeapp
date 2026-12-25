import { createHash, randomBytes } from 'node:crypto';

/** Token audiences: a staff token can never call customer endpoints, and vice versa. */
export const Audience = { STAFF: 'staff', CUSTOMER: 'customer' } as const;
export type Audience = (typeof Audience)[keyof typeof Audience];

export const JWT_ISSUER = 'storeapp';

/**
 * Auth cookies (docs/01-architecture.md §5). The browser reaches the API through the
 * Next.js `/api` rewrite, so these are same-origin. The refresh cookie is only sent to
 * the staff auth routes.
 */
export const StaffCookie = {
  ACCESS: 'sa_staff_access',
  REFRESH: 'sa_staff_refresh',
} as const;
/** Double-submit CSRF cookie, readable by the web app's JavaScript. */
export const CSRF_COOKIE = 'sa_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export const ACCESS_COOKIE_PATH = '/api';
export const STAFF_REFRESH_COOKIE_PATH = '/api/v1/auth/staff';

/** 32 random bytes, base64url: refresh tokens, link tokens and CSRF tokens. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Tokens are stored and looked up by hash only. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
