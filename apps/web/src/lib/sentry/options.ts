import { scrubBreadcrumb, scrubEvent } from './scrub-event';

/** Options shared by the browser and server SDKs. Sentry stays off without a DSN. */
export function sentryOptions(dsn: string | undefined, environment: string | undefined) {
  const rate = Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? '0');
  return {
    dsn,
    enabled: Boolean(dsn),
    environment,
    release: process.env.NEXT_PUBLIC_APP_RELEASE,
    sendDefaultPii: false,
    tracesSampleRate: Number.isFinite(rate) ? Math.min(Math.max(rate, 0), 1) : 0,
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
  };
}
