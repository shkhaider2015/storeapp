import { type Schema } from '@storeapp/api-client';
import { DEFAULT_THEME, type Theme, themeSchema, WebCacheTag } from '@storeapp/shared';
import { serverFetch } from '../api/server-fetch';

/** Server components only. What every page needs from the store settings (brand and theme). */
export interface SiteSettings {
  brandName: { en: string; ur: string };
  theme: Theme;
  contact: { email: string | null; phoneE164: string | null; whatsappE164: string | null };
}

export const FALLBACK_SETTINGS: SiteSettings = {
  brandName: { en: 'Storeapp', ur: 'اسٹور ایپ' },
  theme: DEFAULT_THEME,
  contact: { email: null, phoneE164: null, whatsappE164: null },
};

/**
 * Public store settings from the API, cached until staff change them. Falls back to the
 * seeded defaults so pages still render (with the default theme) if the API is unreachable.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  // No API during `next build`; every page reading settings renders per request anyway.
  if (process.env.NEXT_PHASE === 'phase-production-build') return FALLBACK_SETTINGS;
  try {
    const data = await serverFetch<Schema<'PublicSettingsDto'>>('/store/settings', {
      tags: [WebCacheTag.SETTINGS],
    });
    if (!data) throw new Error('the API has no store settings');
    const theme = themeSchema.safeParse(data.theme);
    return {
      brandName: data.brandName,
      theme: theme.success ? theme.data : DEFAULT_THEME,
      contact: data.contact,
    };
  } catch (err) {
    console.warn('[settings] using fallback settings:', (err as Error).message); // eslint-disable-line no-console
    return FALLBACK_SETTINGS;
  }
}
