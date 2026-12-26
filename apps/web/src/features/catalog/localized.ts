import { type Locale } from '@storeapp/shared';

/** The text in the page's language; English while the Urdu is missing. */
export function localText<T extends string | null>(
  en: T,
  ur: string | null,
  locale: Locale,
): T | string {
  return (locale === 'ur' && ur) || en;
}

/** A record's name in the page's language; English while the Urdu is missing. */
export function localName(
  record: { nameEn: string; nameUr: string | null },
  locale: Locale,
): string {
  return localText(record.nameEn, record.nameUr, locale);
}

export function localLabel(
  record: { labelEn: string; labelUr: string | null },
  locale: Locale,
): string {
  return localText(record.labelEn, record.labelUr, locale);
}
