/**
 * Redaction for logs, Sentry events, audit diffs and provider request/response logs
 * (CLAUDE.md rule 16). Add new sensitive field names here, not in the apps.
 */

export const REDACTED = '[REDACTED]';

/** Exact key names (compared case-insensitively, ignoring `_` and `-`). */
const SENSITIVE_KEYS = new Set(
  [
    'authorization',
    'cookie',
    'set-cookie',
    'x-csrf-token',
    'otp',
    'otp_code',
    'code_hash',
    'secret',
    'client_secret',
    'api_key',
    'apikey',
    'private_key',
    'card_number',
    'pan',
    'cvv',
    'cvc',
    'expiry',
    'payee_details',
    'iban',
    'account_number',
  ].map(normalizeKey),
);

/** Key fragments: any key containing one of these is sensitive. */
const SENSITIVE_FRAGMENTS = ['password', 'passwd', 'token', 'secret'].map(normalizeKey);

/** Keys that contain a fragment but hold no secret (flags and timestamps). */
const NOT_SENSITIVE = new Set(
  ['password_change_required', 'password_changed_at', 'has_password'].map(normalizeKey),
);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[-_]/g, '');
}

export function isSensitiveKey(key: string): boolean {
  const k = normalizeKey(key);
  if (NOT_SENSITIVE.has(k)) return false;
  return SENSITIVE_KEYS.has(k) || SENSITIVE_FRAGMENTS.some((f) => k.includes(f));
}

const MAX_DEPTH = 8;

/** Returns a deep copy with sensitive keys replaced by `[REDACTED]`. */
export function redact<T>(value: T, depth = 0): T {
  if (value === null || typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return REDACTED as T;
  if (Array.isArray(value)) return value.map((v: unknown) => redact(v, depth + 1)) as T;
  if (value instanceof Date) return value;
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    out[key] = isSensitiveKey(key) ? REDACTED : redact(v, depth + 1);
  }
  return out as T;
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Pakistani mobiles (+92 3xx…, 0092…, 03xx…), allowing spaces/dashes.
const PK_PHONE = /(?:\+92|0092|\b0)[\s-]?3\d{2}[\s-]?\d{7}\b/g;
// 13–19 digit runs (optionally spaced/dashed) that look like card numbers.
const CARD = /\b(?:\d[ -]?){12,18}\d\b/g;

/** Masks emails, Pakistani phone numbers and card-like numbers in free text. */
export function scrubText(text: string): string {
  return text.replace(CARD, '[card]').replace(EMAIL, '[email]').replace(PK_PHONE, '[phone]');
}

/** Masks a phone number, keeping the operator and the last digits: `+92300***4567`. */
export function maskPhone(phone: string): string {
  return phone.length < 10 ? '***' : `${phone.slice(0, 6)}***${phone.slice(-4)}`;
}

/** Masks a name or address line for audit snapshots: `Ayesha Khan` → `A***`. */
export function maskText(text: string): string {
  return text ? `${[...text][0]}***` : text;
}

/** Masks an email for logs and audit metadata: `ali.khan@example.pk` → `a***@example.pk`. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email[0]}***${email.slice(at)}`;
}
