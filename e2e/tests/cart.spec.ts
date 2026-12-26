import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  callApi,
  choose,
  expectAccessible,
  lastMessage,
  refreshStorefront,
  setThemeCookie,
  signInAsSuperAdmin,
} from './support';

/** Phase 10: coupons and shipping zones in the admin, and the cart they apply to. */
test.describe.configure({ mode: 'serial' });

interface Created {
  id: string;
  version: number;
}
interface Product extends Created {
  variants: Created[];
}

const run = String(Date.now()).slice(-6);
const phone = { typed: `0305 1${run}`, e164: `+923051${run}` };
const PASSWORD = 'a long customer passphrase';
let shawl: { id: string; variantId: string };

/** A product with one variant and no options. */
async function product(
  page: Page,
  names: { nameEn: string; nameUr: string; slug: string; primaryCategoryId: string },
  offer: { price: number; stock: number },
  isReturnable?: boolean,
) {
  const { id } = await callApi<Created>(page, 'POST', '/admin/products', names);
  let current = await callApi<Product>(page, 'POST', `/admin/products/${id}/variants/generate`, {
    combinations: [{ valueIds: [], ...offer }],
  });
  if (isReturnable !== undefined) {
    current = await callApi<Product>(page, 'PATCH', `/admin/products/${id}`, {
      version: current.version,
      isReturnable,
    });
  }
  await callApi(page, 'POST', `/admin/products/${id}/publish`, { version: current.version });
  return { id, variantId: current.variants[0]!.id };
}

async function prepareCatalog(browser: Browser) {
  const page = await browser.newPage();
  await signInAsSuperAdmin(page);
  const category = await callApi<Created>(page, 'POST', '/admin/categories', {
    nameEn: 'Winter shawls',
    nameUr: 'سردیوں کی شالیں',
    slug: 'winter-shawls',
  });
  await callApi(page, 'POST', `/admin/categories/${category.id}/publish`, {
    version: category.version,
  });
  shawl = await product(
    page,
    {
      nameEn: 'Pashmina shawl',
      nameUr: 'پشمینہ شال',
      slug: 'pashmina-shawl',
      primaryCategoryId: category.id,
    },
    { price: 200_000, stock: 4 },
  );
  await product(
    page,
    {
      nameEn: 'Sample brooch',
      nameUr: 'نمونہ بروچ',
      slug: 'sample-brooch',
      primaryCategoryId: category.id,
    },
    { price: 50_000, stock: 20 },
    false,
  );
  await page.close();
}

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(120_000);
  await prepareCatalog(browser);
  await refreshStorefront(request);
});

const line = (page: Page, name: string) =>
  page.getByRole('list', { name: 'Items in your cart' }).getByRole('listitem').filter({
    hasText: name,
  });
const summary = (page: Page) => page.getByRole('region', { name: 'Order summary' });

async function addToCart(page: Page, slug: string) {
  await page.goto(`/en/p/${slug}`);
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText('Added to your cart.')).toBeVisible();
}

test('makes a coupon in the admin', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await page.getByRole('navigation').getByText('Coupons', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Coupons' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'New coupon' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Code').fill('winter 20');
  await form.getByLabel('Discount (%)').fill('120');
  await choose(page, form.getByLabel('Applies to'), 'Some categories');
  await form.getByRole('button', { name: 'Create coupon' }).click();
  await expect(form.getByText('3 to 30 letters, digits')).toBeVisible();
  await expect(form.getByText('Enter a percentage above 0')).toBeVisible();
  await expect(form.getByText('Choose at least one')).toBeVisible();
  await expectAccessible(page);

  await form.getByLabel('Code').fill('winter-20');
  await form.getByLabel('Discount (%)').fill('20');
  await form.getByLabel('Lowest order value (Rs)').fill('3000');
  await choose(page, form.getByLabel('Applies to'), 'Some products');
  await form.getByLabel('Products', { exact: true }).fill('Pashmina');
  await page.locator('.ant-select-item-option').getByText('Pashmina shawl').click();
  await form.getByLabel('Starts').fill('2026-01-01T00:00');
  await form.getByRole('button', { name: 'Create coupon' }).click();
  await expect(page.getByText('Coupon created')).toBeVisible();

  const row = page.getByRole('row').filter({ hasText: 'WINTER-20' });
  await expect(row).toContainText('20%');
  await expect(row).toContainText('Active');

  // What was saved comes back, in Pakistan time.
  await row.getByRole('button', { name: 'Edit WINTER-20' }).click();
  await expect(form.getByLabel('Code')).toBeDisabled();
  await expect(form.getByLabel('Starts')).toHaveValue('2026-01-01T00:00');
  await expect(form.getByText('Pashmina shawl')).toBeVisible();
  await form.getByLabel('Note').fill('For the winter sale');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('For the winter sale');

  await row.getByRole('button', { name: 'Uses of WINTER-20' }).click();
  await expect(page.getByText('Nobody has used this coupon yet')).toBeVisible();
});

test('puts cities into a shipping zone', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await page.getByRole('navigation').getByText('Shipping', { exact: true }).click();
  await expect(page.getByText('Cities outside an active zone pay')).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'New zone' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Name').fill('Karachi and nearby');
  await form.getByLabel('Delivery fee (Rs)').fill('150');
  await form.getByLabel('Cities').fill('karach');
  await page.locator('.ant-select-item-option').getByText('Karachi', { exact: true }).click();
  // The list stays open for more cities until the focus goes elsewhere.
  await form.getByLabel('Name').click();
  await form.getByRole('button', { name: 'Create zone' }).click();
  await expect(page.getByText('Zone created')).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 'Karachi and nearby' });
  await expect(row).toContainText('Rs 150');

  await page.getByRole('tab', { name: 'Cities' }).click();
  await page.getByRole('searchbox', { name: 'Search cities' }).fill('Karachi');
  await page.keyboard.press('Enter');
  const city = page.getByRole('row').filter({ hasText: 'کراچی' });
  await expect(city).toContainText('Karachi and nearby');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Add city' }).click();
  await form.getByLabel('Name (English)').fill('Testabad');
  await form.getByLabel('Name (اردو)').fill('ٹیسٹ آباد');
  await choose(page, form.getByLabel('Province'), 'Punjab');
  await form.getByRole('button', { name: 'Add city' }).click();
  await expect(page.getByText('City added')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search cities' }).fill('Testabad');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Delete Testabad' }).click();
  await page.getByRole('tooltip').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('City deleted')).toBeVisible();
});

test('keeps a guest’s cart, with the API’s prices, stock and coupon', async ({ page }) => {
  await page.goto('/en/cart');
  await expect(page.getByText('Your cart is empty.')).toBeVisible();
  await expectAccessible(page);

  await page.goto('/en/p/pashmina-shawl');
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText('Added to your cart.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Cart: 2 items' })).toBeVisible();
  await expectAccessible(page);
  // Two are in the cart already and four in stock.
  await page.getByRole('button', { name: 'One more' }).click();
  await page.getByRole('button', { name: 'Add to cart' }).click();
  await expect(page.getByText("There aren't that many left.")).toBeVisible();

  await addToCart(page, 'sample-brooch');
  await page.getByRole('link', { name: 'View cart' }).click();
  await expect(page).toHaveURL(/\/en\/cart$/);
  await expect(line(page, 'Pashmina shawl')).toContainText('Rs 4,000');
  await expect(line(page, 'Sample brooch')).toContainText('Final sale');
  await expect(line(page, 'Pashmina shawl')).not.toContainText('Final sale');
  await expect(summary(page)).toContainText('Rs 4,500');
  await expect(summary(page).getByRole('button', { name: 'Checkout' })).toBeDisabled();

  // Several clicks become one change.
  const more = page.getByRole('button', { name: 'One more of Sample brooch' });
  await more.click();
  await more.click();
  await expect(summary(page)).toContainText('Rs 5,500');
  await expect(page.getByRole('link', { name: 'Cart: 5 items' })).toBeVisible();

  const code = page.getByLabel('Coupon code');
  await code.fill('nope-1');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(page.getByText("We don't know this code.")).toBeVisible();
  await expectAccessible(page);
  await code.fill('winter-20');
  await page.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(summary(page)).toContainText('Coupon: WINTER-20');
  // 20 % of the shawls only.
  await expect(summary(page)).toContainText('Rs 800');
  await expect(summary(page)).toContainText('Rs 4,700');

  // Below the minimum the coupon stays, says why, and takes nothing off.
  await page.getByRole('button', { name: 'One less of Pashmina shawl' }).click();
  await page.getByRole('button', { name: 'Remove Sample brooch' }).click();
  await expect(summary(page)).toContainText('This coupon needs items worth at least Rs 3,000.');
  await expect(summary(page)).not.toContainText('Discount');
  await expect(line(page, 'Sample brooch')).toHaveCount(0);
  await expectAccessible(page);

  // On a small phone nothing sticks out of the page or the header.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.reload();
  await expect(line(page, 'Pashmina shawl')).toContainText('Rs 2,000');
  await expect(page.getByRole('link', { name: 'Cart: 1 item' })).toBeVisible();
  const overflowing = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('header, header > div, main')]
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map((element) => element.tagName),
  );
  expect(overflowing).toEqual([]);
});

test('moves the guest’s cart into the account on signing in', async ({
  page,
  request,
  browser,
}) => {
  await addToCart(page, 'pashmina-shawl');
  await page.goto('/en/login?next=/en/cart');
  await page.getByLabel('Mobile number').fill(phone.typed);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(page.getByLabel('Code', { exact: true })).toBeVisible();
  const { values } = await lastMessage(request, phone.e164);
  await page.getByLabel('Code', { exact: true }).fill(values.code!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/cart$/);
  await expect(line(page, 'Pashmina shawl')).toContainText('Rs 2,000');

  // The access token ends long before the session: the cart must not turn into a guest's.
  const cookies = await page.context().cookies();
  const access = cookies.find((c) => c.name === 'sa_customer_access')!;
  await page.context().addCookies([{ ...access, value: 'expired' }]);
  await page.reload();
  await expect(line(page, 'Pashmina shawl')).toContainText('Rs 2,000');

  await page.goto('/en/account');
  await page.getByRole('button', { name: 'Add a password' }).click();
  await page.getByLabel('New password').fill(PASSWORD);
  await page.getByLabel('Repeat the password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Your password is saved.')).toBeVisible();

  // The account's cart, on another device that has four shawls in its guest cart. Only four
  // are in stock, so not all five fit.
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const tab = await other.newPage();
  await tab.goto('/en/p/pashmina-shawl');
  for (let i = 0; i < 3; i++) await tab.getByRole('button', { name: 'One more' }).click();
  await tab.getByRole('button', { name: 'Add to cart' }).click();
  await expect(tab.getByRole('link', { name: 'Cart: 4 items' })).toBeVisible();
  // Another code would have to wait a minute.
  await tab.goto('/en/login?next=/en/cart');
  await tab.getByRole('button', { name: 'Password', exact: true }).click();
  await tab.getByLabel('Email or mobile number').fill(phone.typed);
  await tab.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await tab.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(tab.getByText('Pashmina shawl: the quantity is lower')).toBeVisible();
  await expect(tab.getByRole('link', { name: 'Cart: 4 items' })).toBeVisible();
  await expectAccessible(tab);
  // Still there after a change, gone once read.
  await tab.getByRole('button', { name: 'One less of Pashmina shawl' }).click();
  await expect(tab.getByRole('link', { name: 'Cart: 3 items' })).toBeVisible();
  await tab.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(tab.getByText('the quantity is lower')).toHaveCount(0);

  // Signing out leaves nothing of the account behind.
  await tab.goto('/en/account');
  await tab.getByRole('button', { name: 'Sign out' }).click();
  await expect(tab.getByRole('link', { name: 'Empty cart' })).toBeVisible();
  await other.close();
});

test('warns about sold-out items, in Urdu and the dark theme', async ({
  page,
  browser,
  baseURL,
}) => {
  await setThemeCookie(page.context(), baseURL!, 'dark');
  await addToCart(page, 'pashmina-shawl');
  const admin = await browser.newPage();
  await signInAsSuperAdmin(admin);
  await admin.evaluate(
    async ([variantId]) => {
      const csrf = /(?:^|; )sa_csrf=([^;]*)/.exec(document.cookie)?.[1] ?? '';
      const response = await fetch('/api/v1/admin/inventory/adjustments', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-csrf-token': decodeURIComponent(csrf),
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          variantId,
          type: 'DAMAGED_WRITE_OFF',
          delta: -4,
          reason: 'Water damage',
        }),
      });
      if (!response.ok) throw new Error(await response.text());
    },
    [shawl.variantId],
  );
  await admin.close();

  await page.goto('/ur/cart');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const items = page.getByRole('list', { name: 'آپ کی ٹوکری کی چیزیں' });
  await expect(items.getByRole('listitem')).toContainText('پشمینہ شال');
  await expect(items.getByRole('listitem')).toContainText('ختم ہو گیا۔');
  await expect(page.getByText('پہلے نشان زد چیزیں تبدیل کریں یا نکالیں۔')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'نکالیں: پشمینہ شال' }).click();
  await expect(page.getByText('آپ کی ٹوکری خالی ہے۔')).toBeVisible();
});
