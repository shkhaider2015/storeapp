import type { ReactNode } from 'react';
import { DEFAULT_LOCALE, LOCALE_DIRECTION } from '@storeapp/shared';

/**
 * Temporary root layout. Phase 4 replaces it with app/[locale]/layout.tsx
 * (next-intl, theme cookie, CSS variables, Ant Design registry, fonts).
 */
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang={DEFAULT_LOCALE} dir={LOCALE_DIRECTION[DEFAULT_LOCALE]}>
      <body>{children}</body>
    </html>
  );
}
