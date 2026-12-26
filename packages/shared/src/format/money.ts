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

/** Basis points in one percent: percentages are stored as whole numbers too. */
export const BPS_PER_PERCENT = 100;

/** `bps` of an amount, rounded down to whole paisa (docs/11-workflows.md §11). */
export function percentageOf(paisa: number, bps: number): number {
  assertPaisa(paisa);
  // BigInt: the product may be larger than a safe integer.
  return Number((BigInt(paisa) * BigInt(bps)) / BigInt(100 * BPS_PER_PERCENT));
}

/** Basis points as a percentage for inputs and display: 1250 → "12.50", 1000 → "10". */
export function bpsToPercentInput(bps: number): string {
  return paisaToRupeeInput(bps);
}

/** A percentage typed by a person ("12.5" → 1250), or null; at most 2 decimals. */
export function parsePercentInput(text: string): number | null {
  return parseRupeeInput(text);
}

/**
 * Splits an amount over lines in proportion to their weights, by largest remainder: the
 * shares are whole paisa and always add up to `amount`. Equal remainders go to the earlier
 * line. With `amount` at most the sum of the weights, no share exceeds its weight.
 */
export function allocate(amount: number, weights: readonly number[]): number[] {
  assertPaisa(amount);
  weights.forEach(assertPaisa);
  if (amount < 0 || weights.some((w) => w < 0)) throw new RangeError('Cannot split below zero');
  const total = weights.reduce((sum, w) => sum + BigInt(w), 0n);
  if (total === 0n) {
    if (amount === 0) return weights.map(() => 0);
    throw new RangeError('Nothing to split the amount over');
  }
  const parts = weights.map((weight, index) => {
    const product = BigInt(amount) * BigInt(weight);
    return { index, share: Number(product / total), remainder: product % total };
  });
  let left = amount - parts.reduce((sum, p) => sum + p.share, 0);
  const byRemainder = [...parts].sort((a, b) =>
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1,
  );
  for (const part of byRemainder) {
    if (left === 0) break;
    part.share += 1;
    left -= 1;
  }
  return parts.map((p) => p.share);
}
