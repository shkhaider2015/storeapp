import type { Breadcrumb, ErrorEvent } from '@sentry/nestjs';
import { isSensitiveKey, REDACTED, redact, scrubText } from '@storeapp/shared';
import { scrubUrl } from '../logging/scrub-url';

/** Routes whose request bodies are never sent to Sentry (docs/07-integrations.md §7). */
const BODY_FREE_ROUTES = /\/(auth|account|checkout|payments|webhooks)(\/|$)/;

function scrubHeaders(headers: Record<string, string> | undefined) {
  if (!headers) return headers;
  return Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k, isSensitiveKey(k) ? REDACTED : v]),
  );
}

/**
 * Sentry `beforeSend`: removes secrets and personal data before an event leaves
 * the server (CLAUDE.md rule 16).
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    const url = event.request.url;
    event.request.url = scrubUrl(url);
    event.request.headers = scrubHeaders(event.request.headers);
    delete event.request.cookies;
    if (typeof event.request.query_string === 'string') {
      event.request.query_string = scrubUrl(`?${event.request.query_string}`)?.slice(1);
    } else if (event.request.query_string) {
      event.request.query_string = redact(event.request.query_string);
    }
    if (url && BODY_FREE_ROUTES.test(url)) delete event.request.data;
    else if (event.request.data !== undefined) event.request.data = redact(event.request.data);
  }
  if (event.user) event.user = event.user.id === undefined ? {} : { id: event.user.id };
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
    for (const frame of ex.stacktrace?.frames ?? []) {
      // Source lines and local variables can carry personal data too.
      delete frame.vars;
      if (frame.context_line) frame.context_line = scrubText(frame.context_line);
      frame.pre_context = frame.pre_context?.map(scrubText);
      frame.post_context = frame.post_context?.map(scrubText);
    }
  }
  if (event.extra) event.extra = redact(event.extra);
  if (event.contexts) event.contexts = redact(event.contexts);
  return event;
}

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  if (breadcrumb.message) breadcrumb.message = scrubText(breadcrumb.message);
  if (breadcrumb.data) {
    const data = redact(breadcrumb.data);
    if (typeof data.url === 'string') data.url = scrubUrl(data.url);
    breadcrumb.data = data;
  }
  return breadcrumb;
}
