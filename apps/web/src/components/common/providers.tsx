'use client';

import { type ReactNode } from 'react';
import { StoreProvider } from '@/store/store-provider';
import { type ThemeMode } from '@/theme/css-vars';
import { type ClientSiteSettings, SiteSettingsProvider } from './site-settings';

/** Client providers shared by the storefront and admin. */
export function Providers({
  settings,
  themeMode,
  children,
}: {
  settings: ClientSiteSettings;
  themeMode: ThemeMode;
  children: ReactNode;
}) {
  return (
    <SiteSettingsProvider value={settings}>
      <StoreProvider themeMode={themeMode}>{children}</StoreProvider>
    </SiteSettingsProvider>
  );
}
