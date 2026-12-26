import type { Breadcrumb, ErrorEvent } from '@sentry/nextjs';
import { isSensitiveKey, REDACTED, redact, scrubText } from '@storeapp/shared';

/** Requests whose bodies are never sent (sign-in, passwords, accounts, checkout). */
const BODY_FREE =
  /\/(auth|account|checkout|payments|admin\/(login|reset-password|accept-invite))(\/|$|\?)/;

/** Query values that look like secrets are replaced; link tokens live in the fragment. */
export function scrubUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  const base = url.split('#')[0]!;
  const hasFragment = url.includes('#');
  try {
    const parsed = new URL(base, 'http://x');
    for (const key of [...parsed.searchParams.keys()]) {
      if (isSensitiveKey(key)) parsed.searchParams.set(key, REDACTED);
    }
    const out = base.startsWith('http') ? parsed.toString() : `${parsed.pathname}${parsed.search}`;
    return hasFragment ? `${out}#${REDACTED}` : out;
  } catch {
    return scrubText(base);
  }
}

/**
 * Sentry `beforeSend` for the web app: no cookies, no personal data, no secrets
 * (CLAUDE.md rule 16). Same rules as the API's scrubber.
 */
export function scrubEvent(event: ErrorEvent): ErrorEvent {
  if (event.request) {
    const url = event.request.url;
    event.request.url = scrubUrl(url);
    delete event.request.cookies;
    if (event.request.headers) {
      event.request.headers = Object.fromEntries(
        Object.entries(event.request.headers).map(([k, v]) => [
          k,
          isSensitiveKey(k) || k.toLowerCase() === 'cookie' ? REDACTED : v,
        ]),
      );
    }
    if (url && BODY_FREE.test(url)) delete event.request.data;
    else if (event.request.data !== undefined) event.request.data = redact(event.request.data);
  }
  if (event.user) event.user = event.user.id === undefined ? {} : { id: event.user.id };
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
    for (const frame of ex.stacktrace?.frames ?? []) {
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

export function scrubBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  // Form input breadcrumbs can carry what people type.
  if (breadcrumb.category === 'ui.input') return null;
  if (breadcrumb.message) breadcrumb.message = scrubText(breadcrumb.message);
  if (breadcrumb.data) {
    const data = redact(breadcrumb.data);
    if (typeof data.url === 'string') data.url = scrubUrl(data.url);
    if (typeof data.from === 'string') data.from = scrubUrl(data.from);
    if (typeof data.to === 'string') data.to = scrubUrl(data.to);
    breadcrumb.data = data;
  }
  return breadcrumb;
}
