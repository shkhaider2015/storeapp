import * as Sentry from '@sentry/nextjs';
import { serverEnv } from './lib/env';
import { sentryOptions } from './lib/sentry/options';

/** Runs once when the server starts: validate configuration, then start Sentry. */
export function register(): void {
  serverEnv();
  if (process.env.NODE_ENV === 'production' && !process.env.WEB_BASE_URL) {
    // eslint-disable-next-line no-console
    console.warn('[env] WEB_BASE_URL is not set: search engines get links to localhost');
  }
  if (process.env.NEXT_RUNTIME === 'nodejs' || process.env.NEXT_RUNTIME === 'edge') {
    Sentry.init(sentryOptions(process.env.SENTRY_DSN, process.env.SENTRY_ENVIRONMENT));
  }
}

/** Errors from server components, route handlers and the proxy. */
export const onRequestError = Sentry.captureRequestError;
