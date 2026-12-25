import { type Locale } from '../constants/locales';

/** PKR has 2 minor units: amounts are stored and sent as integer paisa (CLAUDE.md rule 3). */
export const PAISA_PER_RUPEE = 100;

const NUMBER_LOCALE: Record<Locale, string> = {
  en: 'en-PK',
  // Western digits in Urdu too (docs/10 §6).
  ur: 'ur-PK-u-nu-latn',
};

/** The Intl locale tag for a UI locale (always Western digits). */
export function intlLocale(locale: Locale): string {
  return NUMBER_LOCALE[locale];
}

/** Grouped number with Western digits, e.g. 1,250 in both languages. */
export function formatNumber(value: number, locale: Locale, maximumFractionDigits = 0): string {
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits }).format(value);
}

function assertPaisa(paisa: number): void {
  if (!Number.isSafeInteger(paisa)) throw new RangeError(`Not a whole paisa amount: ${paisa}`);
}

/**
 * Display a paisa amount: en `Rs 1,250`, ur `1,250 روپے` (docs/10 §6). Paisa are shown
 * only when not zero (`Rs 1,250.50`).
 */
export function formatMoney(paisa: number, locale: Locale): string {
  assertPaisa(paisa);
  const abs = Math.abs(paisa);
  const fraction = abs % PAISA_PER_RUPEE === 0 ? 0 : 2;
  const amount = new Intl.NumberFormat(intlLocale(locale), {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  }).format(abs / PAISA_PER_RUPEE);
  const sign = paisa < 0 ? '-' : '';
  return locale === 'ur' ? `${sign}${amount} روپے` : `${sign}Rs ${amount}`;
}

/** Paisa as a plain rupee string for inputs: 125050 → "1250.50", 125000 → "1250". */
export function paisaToRupeeInput(paisa: number): string {
  assertPaisa(paisa);
  const sign = paisa < 0 ? '-' : '';
  const abs = Math.abs(paisa);
  const rupees = Math.trunc(abs / PAISA_PER_RUPEE);
  const rest = abs % PAISA_PER_RUPEE;
  return rest === 0 ? `${sign}${rupees}` : `${sign}${rupees}.${String(rest).padStart(2, '0')}`;
}

const RUPEE_INPUT = /^(\d{1,13})(?:\.(\d{1,2}))?$/;

/**
 * Parses a rupee amount typed by a person ("1,250.5" → 125050) without floating point.
 * Returns null for anything that is not a non-negative amount with at most 2 decimals.
 */
export function parseRupeeInput(text: string): number | null {
  const match = RUPEE_INPUT.exec(text.trim().replace(/,/g, ''));
  if (!match) return null;
  const rupees = Number(match[1]);
  const paisa = Number((match[2] ?? '').padEnd(2, '0'));
  const total = rupees * PAISA_PER_RUPEE + paisa;
  return Number.isSafeInteger(total) ? total : null;
}
