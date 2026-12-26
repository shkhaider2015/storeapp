import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Locator,
  type Page,
} from '@playwright/test';
import axe from 'axe-core';

/** The seeded SUPER_ADMIN of the test database (apps/api/test/support/test-env.js). */
export const SUPER_ADMIN = {
  email: 'superadmin@e2e.test',
  temporaryPassword: 'e2e-temporary-password',
  newPassword: 'a long e2e passphrase for the super admin',
};

/** Shared by the API and web servers under test (playwright.config.ts). */
export const INTERNAL_API_SECRET = 'e2e-only-internal-secret-0123456789abcdef';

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

/**
 * Drops the web server's cached catalog after a test changed it. In production the API's
 * worker sends this; no worker runs in the browser tests.
 */
export async function refreshStorefront(request: APIRequestContext): Promise<void> {
  const response = await request.post('/api/revalidate', {
    headers: { 'x-internal-key': INTERNAL_API_SECRET },
    data: { tags: ['products', 'categories'] },
  });
  expect(response.status()).toBe(204);
}

/** Fails on WCAG 2.1 A and AA problems axe can find in the page as it is now. */
export async function expectAccessible(page: Page): Promise<void> {
  await page.evaluate(axe.source);
  // Halfway through a transition colours are neither the old nor the new ones.
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity)
        .map((animation) => animation.finished),
    ),
  );
  const violations = await page.evaluate(async () => {
    const { axe: runner } = window as unknown as { axe: typeof axe };
    const result = await runner.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
    });
    return result.violations.map(({ id, help, nodes }) => ({
      id,
      help,
      where: nodes.map((n) => `${n.target.join(' ')}: ${n.failureSummary}`),
    }));
  });
  expect(violations).toEqual([]);
}

export interface QueuedMessage {
  event: string;
  values: Partial<Record<'code' | 'link' | 'name', string>>;
}

/**
 * The newest message queued for a phone (+92…) or email address. No worker runs in the
 * browser tests; the API offers this only with NODE_ENV=test.
 */
export async function lastMessage(request: APIRequestContext, to: string): Promise<QueuedMessage> {
  const response = await request.get('/api/v1/test/messages/last', { params: { to } });
  expect(response.status(), `a message queued for ${to}`).toBe(200);
  return ((await response.json()) as { data: QueuedMessage }).data;
}

/**
 * Picks options of an Ant Design select. Waits until the list has opened: a click during its
 * animation can be lost. A searchable select gets the option typed first: its list is virtual
 * and only draws what is in view, which other suites' records can push out of it. A single
 * select is left once its list has closed: while it closes, the list is still on the page (and
 * axe finds its listbox without a name).
 */
export async function choose(page: Page, select: Locator, ...options: string[]): Promise<void> {
  await select.click();
  const list = page.locator(
    '.ant-select-dropdown:not(.ant-select-dropdown-hidden):not([class*="ant-slide-up-"])',
  );
  const searchable = await select.isEditable().catch(() => false);
  const multiple = await select.evaluate(
    (element) => element.closest('.ant-select')?.classList.contains('ant-select-multiple') ?? false,
  );
  for (const option of options) {
    if (searchable) await select.fill(option);
    await list.getByText(option, { exact: true }).click();
  }
  if (!multiple) {
    await expect(page.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')).toHaveCount(
      0,
    );
  }
}

export interface Created {
  id: string;
  version: number;
}

/** A product with one variant and no options. */
export async function createProduct(
  page: Page,
  names: { nameEn: string; nameUr: string; slug: string; primaryCategoryId: string },
  offer: { price: number; stock: number },
  isReturnable?: boolean,
) {
  const { id } = await callApi<Created>(page, 'POST', '/admin/products', names);
  let current = await callApi<Created & { variants: Created[] }>(
    page,
    'POST',
    `/admin/products/${id}/variants/generate`,
    {
      combinations: [{ valueIds: [], ...offer }],
    },
  );
  if (isReturnable !== undefined) {
    current = await callApi<Created & { variants: Created[] }>(
      page,
      'PATCH',
      `/admin/products/${id}`,
      {
        version: current.version,
        isReturnable,
      },
    );
  }
  await callApi(page, 'POST', `/admin/products/${id}/publish`, { version: current.version });
  return { id, variantId: current.variants[0]!.id };
}

export async function addToCart(page: Page, slug: string) {
  await page.goto(`/en/p/${slug}`);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText('Added to your cart.')).toBeVisible();
}

/** A shopper orders one product, cash on delivery to Lahore. Returns the order number. */
export async function placeCodOrder(
  page: Page,
  request: APIRequestContext,
  slug: string,
  phone: { typed: string; e164: string },
  quantity = 1,
): Promise<string> {
  for (let i = 0; i < quantity; i++) await addToCart(page, slug);
  await page.goto('/en/checkout');
  await page.getByLabel('Full name').fill('Sana Iqbal');
  await page.getByLabel('Mobile number', { exact: true }).fill(phone.typed);
  await page.getByLabel('City').selectOption({ label: 'Lahore' });
  await page.getByLabel('Address', { exact: true }).fill('House 3, Street 8, Garden Town');
  await page.getByLabel('Cash on delivery').check();
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  // The code is sent by then.
  await expect(page.getByRole('heading', { name: 'Confirm your mobile number' })).toBeFocused();
  const { values } = await lastMessage(request, phone.e164);
  await page.getByLabel('Code', { exact: true }).fill(values.code!);
  await page.getByRole('button', { name: 'Confirm and place order' }).click();
  await expect(page.getByRole('heading', { name: /^Thank you! We have your/ })).toBeVisible();
  return /ORD-\d{4}-\d{6}/.exec(page.url())![0];
}

const STAFF_PASSWORD = 'a long e2e passphrase for the warehouse';

/** Invites somebody with one role, as the signed-in super admin, and accepts for them. */
export async function hireStaff(
  admin: Page,
  request: APIRequestContext,
  roleCode: string,
  fullName: string,
): Promise<{ email: string; password: string }> {
  const roles = await callApi<{ id: string; code: string }[]>(admin, 'GET', '/admin/roles');
  const email = `${fullName.toLowerCase().replaceAll(' ', '.')}@e2e.test`;
  const { id } = await callApi<Created>(admin, 'POST', '/admin/staff', {
    fullName,
    email,
    roleIds: [roles.find((role) => role.code === roleCode)!.id],
  });
  const queued = await request.get('/api/v1/test/messages/staff-link', {
    params: { staffUserId: id },
  });
  const { data } = (await queued.json()) as { data: { token: string } };
  const accepted = await request.post('/api/v1/auth/staff/accept-invite', {
    data: { token: data.token, password: STAFF_PASSWORD },
  });
  expect(accepted.status()).toBe(204);
  return { email, password: STAFF_PASSWORD };
}

/** Fails when something is wider than its place, e.g. on a small phone. */
export async function expectNoOverflow(page: Page): Promise<void> {
  const overflowing = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('header, header > div, main')]
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => element.tagName),
  );
  expect(overflowing).toEqual([]);
}
