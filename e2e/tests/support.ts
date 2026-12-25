import { type BrowserContext } from '@playwright/test';

/** The seeded SUPER_ADMIN of the test database (apps/api/test/support/test-env.js). */
export const SUPER_ADMIN = {
  email: 'superadmin@e2e.test',
  temporaryPassword: 'e2e-temporary-password',
  newPassword: 'a long e2e passphrase for the super admin',
};

export type ThemeMode = 'light' | 'dark';

/** Sets the theme cookie the server reads to render the first paint. */
export async function setThemeCookie(
  context: BrowserContext,
  baseURL: string,
  mode: ThemeMode,
): Promise<void> {
  await context.addCookies([{ name: 'theme', value: mode, url: baseURL }]);
}
