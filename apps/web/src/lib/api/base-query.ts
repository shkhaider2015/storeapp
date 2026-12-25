import type { BaseQueryFn, FetchArgs } from '@reduxjs/toolkit/query';
import { fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { sessionEnded } from '@/features/auth/auth-slice';
import { CSRF_COOKIE, CSRF_HEADER } from '../admin-paths';
import { type ApiError, toApiError } from './api-error';
import { readCookie } from './cookies';

/** Same-origin: the web proxies /api/v1 to the API, so cookies and CSRF just work. */
export const API_BASE = '/api/v1';

const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_BASE,
  credentials: 'same-origin',
  prepareHeaders: (headers) => {
    // Double-submit CSRF (docs/01 §5): the header must match the readable cookie.
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers.set(CSRF_HEADER, csrf);
    return headers;
  },
});

/** Requests that must not trigger a refresh (they are the sign-in flow itself). */
const NO_REFRESH = /^\/?auth\/staff\/(login|refresh|logout|password\/(forgot|reset)|accept-invite)/;

let refreshing: Promise<boolean> | null = null;

/** One refresh for every request that hit 401 at the same time (rotation is single-use). */
function refreshSession(...args: Parameters<typeof rawBaseQuery>): Promise<boolean> {
  const [, api, extraOptions] = args;
  refreshing ??= Promise.resolve(
    rawBaseQuery({ url: '/auth/staff/refresh', method: 'POST' }, api, extraOptions),
  )
    .then((result) => !result.error)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/**
 * fetchBaseQuery plus: the CSRF header, one silent refresh and retry when the access
 * token has expired, a `sessionEnded` signal when the session is gone, and errors
 * normalised to ApiError. Responses keep the API envelope (`{ data, meta }`).
 */
export const baseQuery: BaseQueryFn<string | FetchArgs, unknown, ApiError> = async (
  args,
  api,
  extraOptions,
) => {
  let result = await rawBaseQuery(args, api, extraOptions);
  const url = typeof args === 'string' ? args : args.url;
  if (result.error?.status === 401 && !NO_REFRESH.test(url)) {
    const refreshed = await refreshSession(args, api, extraOptions);
    if (refreshed) result = await rawBaseQuery(args, api, extraOptions);
    if (!refreshed || result.error?.status === 401) api.dispatch(sessionEnded());
  }
  if (result.error) return { error: toApiError(result.error), meta: result.meta };
  return { data: result.data, meta: result.meta };
};
