import {
  fillTemplate,
  type Locale,
  LOCALE_DIRECTION,
  type MessageVariable,
  REDACTED,
  SECRET_MESSAGE_VARIABLES,
} from '@storeapp/shared';

export type MessageValues = Partial<Record<MessageVariable, string>>;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Email clients cannot load our fonts, so Urdu names ones that phones and PCs have. */
const FONT: Record<Locale, string> = {
  en: 'Arial, sans-serif',
  ur: "'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', 'Urdu Typesetting', Tahoma, sans-serif",
};

/**
 * The HTML of an email from its plain-text template: an empty line starts a paragraph, and
 * `{{link}}` becomes a link. Everything else is escaped, values included.
 */
export function emailHtml(body: string, locale: Locale, values: MessageValues): string {
  const html: MessageValues = {};
  for (const [name, value] of Object.entries(values)) {
    const safe = escapeHtml(value);
    html[name as MessageVariable] =
      name === 'link' ? `<a href="${safe}" dir="ltr">${safe}</a>` : safe;
  }
  const paragraphs = body
    .split(/\n\s*\n/)
    .map((text) => text.trim())
    .filter(Boolean)
    .map((text) => `<p>${fillTemplate(escapeHtml(text), html).replace(/\n/g, '<br>')}</p>`);
  return [
    `<!doctype html><html lang="${locale}" dir="${LOCALE_DIRECTION[locale]}">`,
    `<body style="font-family: ${escapeHtml(FONT[locale])}; line-height: ${locale === 'ur' ? '2' : '1.5'}">`,
    ...paragraphs,
    '</body></html>',
  ].join('\n');
}

/** The text as it may be stored: codes and links would let the reader into the account. */
export function redactedText(body: string, values: MessageValues): string {
  const safe = { ...values };
  for (const name of SECRET_MESSAGE_VARIABLES) if (name in safe) safe[name] = REDACTED;
  return fillTemplate(body, safe);
}
