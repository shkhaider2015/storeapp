import { type Locale } from '@storeapp/shared';

/** A record's name in the page's language; English while the Urdu is missing. */
export function localName(
  record: { nameEn: string; nameUr: string | null },
  locale: Locale,
): string {
  return (locale === 'ur' && record.nameUr) || record.nameEn;
}

export function localLabel(
  record: { labelEn: string; labelUr: string | null },
  locale: Locale,
): string {
  return localName({ nameEn: record.labelEn, nameUr: record.labelUr }, locale);
}
