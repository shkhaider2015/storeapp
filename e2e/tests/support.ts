import { type BrowserContext, expect, type Page } from '@playwright/test';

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

/**
 * Signs in as the seeded super admin, whether or not an earlier suite in this run already
 * replaced the temporary password (each run starts from a fresh seed).
 */
export async function signInAsSuperAdmin(page: Page): Promise<void> {
  const signIn = async (password: string) => {
    await page.getByLabel('Email').fill(SUPER_ADMIN.email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
  };
  const welcome = page.getByRole('heading', { name: 'Welcome, E2E Super Admin' });
  const wrongPassword = page
    .getByRole('alert')
    .filter({ hasText: 'The email or password is incorrect.' });

  await page.goto('/en/admin/login');
  await signIn(SUPER_ADMIN.newPassword);
  await expect(welcome.or(wrongPassword)).toBeVisible();
  if (await welcome.isVisible()) return;

  await signIn(SUPER_ADMIN.temporaryPassword);
  await page.getByLabel('Current password').fill(SUPER_ADMIN.temporaryPassword);
  await page.getByLabel('New password', { exact: true }).fill(SUPER_ADMIN.newPassword);
  await page.getByLabel('Repeat the new password').fill(SUPER_ADMIN.newPassword);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(welcome).toBeVisible();
}

/**
 * Calls the API as the signed-in user, for records a test needs but does not test. Returns
 * the `data` of the answer.
 */
export async function callApi<T>(
  page: Page,
  method: string,
  path: string,
  body?: object,
): Promise<T> {
  return page.evaluate(
    async ([method, path, body]) => {
      const csrf = /(?:^|; )sa_csrf=([^;]*)/.exec(document.cookie)?.[1] ?? '';
      const response = await fetch(`/api/v1${path}`, {
        method,
        headers: { 'content-type': 'application/json', 'x-csrf-token': decodeURIComponent(csrf) },
        body: body && JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${method} ${path}: ${await response.text()}`);
      return ((await response.json()) as { data: T }).data;
    },
    [method, path, body] as const,
  ) as Promise<T>;
}
