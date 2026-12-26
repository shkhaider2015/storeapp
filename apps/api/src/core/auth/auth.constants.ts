import { createHash, randomBytes } from 'node:crypto';

/** Token audiences: a staff token can never call customer endpoints, and vice versa. */
export const Audience = { STAFF: 'staff', CUSTOMER: 'customer' } as const;
export type Audience = (typeof Audience)[keyof typeof Audience];

export const JWT_ISSUER = 'storeapp';

/**
 * Auth cookies (docs/01-architecture.md §5). The browser reaches the API through the
 * Next.js `/api` rewrite, so these are same-origin. Staff and customers have their own, so
 * a staff member can also shop in the same browser.
 */
export const StaffCookie = {
  ACCESS: 'sa_staff_access',
  REFRESH: 'sa_staff_refresh',
} as const;
export const CustomerCookie = {
  ACCESS: 'sa_customer_access',
  REFRESH: 'sa_customer_refresh',
} as const;
/** Double-submit CSRF cookies, readable by the web app's JavaScript. */
export const CSRF_COOKIE = 'sa_csrf';
export const CUSTOMER_CSRF_COOKIE = 'sa_customer_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export const ACCESS_COOKIE_PATH = '/api';
/** Refresh cookies are only sent to the auth routes of their audience. */
export const STAFF_REFRESH_COOKIE_PATH = '/api/v1/auth/staff';
export const CUSTOMER_REFRESH_COOKIE_PATH = '/api/v1/auth/customer';

/** 32 random bytes, base64url: refresh tokens, link tokens and CSRF tokens. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Tokens are stored and looked up by hash only. */
export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
