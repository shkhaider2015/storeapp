import * as Sentry from '@sentry/nestjs';
import type { Env } from '../config/env.schema';
import { scrubBreadcrumb, scrubEvent } from './scrub-event';

/**
 * Initialises Sentry before the Nest app is created (it must load first to
 * instrument HTTP, Express and Postgres). Does nothing without SENTRY_DSN.
 */
export function initSentry(env: Env, overrides: Partial<Sentry.NodeOptions> = {}): boolean {
  if (!env.SENTRY_DSN) return false;
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT,
    release: env.APP_RELEASE,
    tracesSampleRate: env.SENTRY_TRACES_SAMPLE_RATE,
    // Collect as little as possible; scrubEvent() below is a second layer (rule 16).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: {
        request: {
          allow: ['user-agent', 'content-type', 'accept', 'accept-language', 'x-request-id'],
        },
        response: false,
      },
      httpBodies: [],
      urlQueryParams: true,
    },
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    ...overrides,
  });
  return true;
}
