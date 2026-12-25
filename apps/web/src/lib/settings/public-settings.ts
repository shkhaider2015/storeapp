import { type Schema } from '@storeapp/api-client';
import { DEFAULT_THEME, type Theme, themeSchema } from '@storeapp/shared';
import { serverEnv } from '../env';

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

/** Cache tag cleared by app/api/revalidate/settings after staff save brand or theme. */
export const SETTINGS_TAG = 'settings';

/**
 * Public store settings from the API, cached for 10 minutes. Falls back to the seeded
 * defaults so pages still render (with the default theme) if the API is unreachable.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  // No API during `next build`; every page reading settings renders per request anyway.
  if (process.env.NEXT_PHASE === 'phase-production-build') return FALLBACK_SETTINGS;
  try {
    const res = await fetch(`${serverEnv().apiInternalUrl}/api/v1/store/settings`, {
      next: { revalidate: 600, tags: [SETTINGS_TAG] },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) throw new Error(`settings request failed with ${res.status}`);
    const body = (await res.json()) as { data: Schema<'PublicSettingsDto'> };
    const theme = themeSchema.safeParse(body.data.theme);
    return {
      brandName: body.data.brandName,
      theme: theme.success ? theme.data : DEFAULT_THEME,
      contact: body.data.contact,
    };
  } catch (err) {
    console.warn('[settings] using fallback settings:', (err as Error).message); // eslint-disable-line no-console
    return FALLBACK_SETTINGS;
  }
}
