import { BUSINESS_TZ, isLocale } from '@storeapp/shared';
import { locale as rootLocale } from 'next/root-params';
import { getRequestConfig } from 'next-intl/server';
import { routing } from './routing';

export default getRequestConfig(async ({ locale }) => {
  const candidate = locale ?? (await rootLocale());
  const resolved = candidate && isLocale(candidate) ? candidate : routing.defaultLocale;
  return {
    locale: resolved,
    messages: (await import(`./messages/${resolved}.json`)).default,
    // Business display time zone (CLAUDE.md rule 4); dates use the shared helpers.
    timeZone: BUSINESS_TZ,
  };
});
