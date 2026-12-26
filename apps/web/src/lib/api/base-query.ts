import type { BaseQueryFn, FetchArgs } from '@reduxjs/toolkit/query';
import { fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { customerSessionEnded, sessionEnded } from '@/features/auth/auth-slice';
import { CSRF_COOKIE, CSRF_HEADER } from '../admin-paths';
import { CUSTOMER_CSRF_COOKIE } from '../customer-paths';
import { type ApiError, toApiError } from './api-error';
import { readCookie } from './cookies';

/** Same-origin: the web proxies /api/v1 to the API, so cookies and CSRF just work. */
export const API_BASE = '/api/v1';

/** Staff and customers have separate sessions, which can both be open in one browser. */
interface Audience {
  csrfCookie: string;
  refreshUrl: string;
  /** Requests that must not trigger a refresh (they are the sign-in flow itself). */
  noRefresh: RegExp;
  ended: typeof sessionEnded | typeof customerSessionEnded;
}

const STAFF: Audience = {
  csrfCookie: CSRF_COOKIE,
  refreshUrl: '/auth/staff/refresh',
  noRefresh: /^\/?auth\/staff\/(login|refresh|logout|password\/(forgot|reset)|accept-invite)/,
  ended: sessionEnded,
};
const CUSTOMER: Audience = {
  csrfCookie: CUSTOMER_CSRF_COOKIE,
  refreshUrl: '/auth/customer/refresh',
  noRefresh: /^\/?auth\/customer\//,
  ended: customerSessionEnded,
};

function audienceOf(args: string | FetchArgs): Audience {
  const url = typeof args === 'string' ? args : args.url;
  return /^\/?(account|auth\/customer)(\/|\?|$)/.test(url) || GUEST_ALLOWED.test(url)
    ? CUSTOMER
    : STAFF;
}

/** Guests have a cart and orders too, so an ended session is no reason to stop. */
const GUEST_ALLOWED = /^\/?store\/(cart|checkout|orders)(\/|\?|$)/;

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE,
  credentials: 'same-origin',
  prepareHeaders: (headers, { arg }) => {
    // Double-submit CSRF (docs/01 §5): the header must match a readable cookie. The other
    // session's cookies travel along too, so its token serves when this one has none yet.
    const own = audienceOf(arg);
    const other = own === STAFF ? CUSTOMER : STAFF;
    const csrf = readCookie(own.csrfCookie) ?? readCookie(other.csrfCookie);
    if (csrf) headers.set(CSRF_HEADER, csrf);
    return headers;
  },
});

const refreshing = new Map<Audience, Promise<boolean>>();

/** One refresh for every request that hit 401 at the same time (rotation is single-use). */
function refreshSession(
  audience: Audience,
  ...[api, extraOptions]: [Parameters<typeof rawBaseQuery>[1], Parameters<typeof rawBaseQuery>[2]]
): Promise<boolean> {
  const current = refreshing.get(audience);
  if (current) return current;
  const next = Promise.resolve(
    rawBaseQuery({ url: audience.refreshUrl, method: 'POST' }, api, extraOptions),
  )
    .then((result) => !result.error)
    .finally(() => refreshing.delete(audience));
  refreshing.set(audience, next);
  return next;
}

/**
 * fetchBaseQuery plus: the CSRF header, one silent refresh and retry when the access
 * token has expired, a signal when the session is gone, and errors normalised to ApiError.
 * Responses keep the API envelope (`{ data, meta }`).
 */
export const baseQuery: BaseQueryFn<string | FetchArgs, unknown, ApiError> = async (
  args,
  api,
  extraOptions,
) => {
  const audience = audienceOf(args);
  let result = await rawBaseQuery(args, api, extraOptions);
  const url = typeof args === 'string' ? args : args.url;
  if (result.error?.status === 401 && !audience.noRefresh.test(url)) {
    const refreshed = await refreshSession(audience, api, extraOptions);
    const guest = GUEST_ALLOWED.test(url);
    // A refused refresh clears the session cookies: the retry is then a guest's.
    if (refreshed || guest) result = await rawBaseQuery(args, api, extraOptions);
    if (!guest && (!refreshed || result.error?.status === 401)) api.dispatch(audience.ended());
  }
  if (result.error) return { error: toApiError(result.error), meta: result.meta };
  return { data: result.data, meta: result.meta };
};
