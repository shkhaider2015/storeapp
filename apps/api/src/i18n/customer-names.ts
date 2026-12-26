import { type Locale } from '@storeapp/shared';

/** How we greet a customer who has not told us their name. */
const FALLBACK: Record<Locale, string> = { en: 'there', ur: 'محترم صارف' };

export function customerGreetingName(
  customer: { fullName: string | null },
  locale: Locale,
): string {
  return customer.fullName ?? FALLBACK[locale];
}
