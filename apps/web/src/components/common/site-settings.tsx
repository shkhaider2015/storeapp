'use client';

import { type Locale, type Theme } from '@storeapp/shared';
import { createContext, type ReactNode, useContext } from 'react';

export interface ClientSiteSettings {
  brandName: { en: string; ur: string };
  theme: Theme;
  locale: Locale;
}

const SiteSettingsContext = createContext<ClientSiteSettings | null>(null);

/** Brand and theme from the server, available to client components. */
export function SiteSettingsProvider({
  value,
  children,
}: {
  value: ClientSiteSettings;
  children: ReactNode;
}) {
  return <SiteSettingsContext.Provider value={value}>{children}</SiteSettingsContext.Provider>;
}

export function useSiteSettings(): ClientSiteSettings {
  const value = useContext(SiteSettingsContext);
  if (!value) throw new Error('useSiteSettings must be used inside SiteSettingsProvider');
  return value;
}

export function useBrandName(): string {
  const { brandName, locale } = useSiteSettings();
  return brandName[locale];
}
