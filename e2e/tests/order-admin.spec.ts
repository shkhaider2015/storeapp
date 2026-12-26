import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import {
  addToCart,
  callApi,
  choose,
  type Created,
  createProduct,
  lastMessage,
  refreshStorefront,
  signInAsSuperAdmin,
} from './support';

/**
 * Phase 12: ADMIN works through an order. No worker runs here, so the mock courier's city
 * list is never fetched: the test allows it for Lahore on the couriers screen first.
 */
test.describe.configure({ mode: 'serial' });

const run = String(Date.now()).slice(-6);
const phone = { typed: `0307 1${run}`, e164: `+923071${run}` };

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await signInAsSuperAdmin(page);
  const category = await callApi<Created>(page, 'POST', '/admin/categories', {
    nameEn: 'Cotton shawls',
    nameUr: 'سوتی شالیں',
    slug: 'cotton-shawls',
  });
  await callApi(page, 'POST', `/admin/categories/${category.id}/publish`, {
    version: category.version,
  });
  await createProduct(
    page,
    {
      nameEn: 'Cotton shawl',
      nameUr: 'سوتی شال',
      slug: 'cotton-shawl',
      primaryCategoryId: category.id,
    },
    { price: 150_000, stock: 20 },
  );
  const { version } = await callApi<{ version: number }>(page, 'GET', '/admin/settings');
  await callApi(page, 'PATCH', '/admin/settings/operational', {
    version,
    defaultShippingFee: 20_000,
    freeShippingThreshold: null,
    codFee: 5_000,
    codMaxOrderValue: 1_000_000,
  });
  await page.close();
  await refreshStorefront(request);
});

/** A shopper orders one shawl, cash on delivery. */
async function placeCodOrder(page: Page, request: APIRequestContext): Promise<string> {
  await addToCart(page, 'cotton-shawl');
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

test('lets the mock courier deliver to Lahore', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await page.getByRole('link', { name: 'Couriers' }).first().click();
  await expect(page.getByRole('heading', { name: 'Couriers' })).toBeVisible();
  await page.getByPlaceholder('Find a city').fill('Lahore');
  await page.getByPlaceholder('Find a city').press('Enter');
  const row = page.getByRole('row', { name: /Lahore/ });
  await expect(row).toContainText('Does not deliver');
  await row.getByRole('button', { name: 'Change Lahore' }).click();
  const form = page.getByRole('dialog');
  await form.getByLabel('Allowed').check();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('Required')).toBeVisible();
  await form.getByLabel('Reason').fill('Delivers here, list not fetched yet');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(row).toContainText('Allowed');
  await expect(row).toContainText('Delivers');
});

test('confirms, changes, holds, logs a call and cancels an order', async ({
  page,
  request,
  browser,
}) => {
  test.setTimeout(120_000);
  const shop = await browser.newPage();
  const orderNumber = await placeCodOrder(shop, request);
  await shop.close();

  await signInAsSuperAdmin(page);
  await page.getByRole('link', { name: 'Orders' }).first().click();
  await expect(page.getByRole('tab', { name: /To confirm/ })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.getByPlaceholder('Order number, mobile, name or email').fill(phone.typed);
  await page.getByPlaceholder('Order number, mobile, name or email').press('Enter');
  await page.getByRole('link', { name: orderNumber }).click();
  await expect(page.getByRole('heading', { name: new RegExp(orderNumber) })).toContainText(
    'To confirm',
  );

  // Confirm with the courier that delivers there.
  await page.getByRole('button', { name: 'Confirm', exact: true }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: /Mock courier/ }).check();
  await dialog.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(orderNumber) })).toContainText(
    'Confirmed',
  );
  await expect(page.getByText(/Confirmed with Mock courier by/)).toBeVisible();

  // Two shawls instead of one: the preview comes first, then the change with a reason.
  await page.getByRole('button', { name: 'Edit' }).click();
  const drawer = page.getByRole('dialog');
  await drawer.getByRole('spinbutton', { name: /Quantity of/ }).fill('2');
  await drawer.getByRole('button', { name: 'Check changes' }).click();
  await expect(drawer.getByText('Rs 1,750 → Rs 3,250')).toBeVisible();
  await expect(drawer.getByText('The courier collects Rs 3,250')).toBeVisible();
  await drawer.getByLabel('Reason').fill('Customer asked for a second one');
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Order changed')).toBeVisible();
  await expect(page.getByRole('row', { name: /Cotton shawl/ })).toContainText('2');
  await expect(page.getByText('Changed: items')).toBeVisible();
  expect((await lastMessage(request, phone.e164)).event).toBe('ORDER_UPDATED');

  // Hold and release.
  await page.getByRole('button', { name: 'Put on hold' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Why').fill('Customer travelling until Monday');
  await dialog.getByRole('button', { name: 'Put on hold' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(orderNumber) })).toContainText(
    'On hold',
  );
  await page.getByRole('button', { name: 'Release hold' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Release' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(orderNumber) })).toContainText(
    'Confirmed',
  );

  // A call nobody answered is a risk signal.
  await page.getByLabel('Called, no answer').check();
  await page.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByText('Not reached by phone')).toBeVisible();

  // Cancel, with a reason.
  await page.getByRole('button', { name: 'Cancel order' }).click();
  dialog = page.getByRole('dialog');
  await choose(page, dialog.getByRole('combobox'), 'Duplicate order');
  await dialog.getByRole('button', { name: 'Cancel order' }).click();
  await expect(page.getByRole('heading', { name: new RegExp(orderNumber) })).toContainText(
    'Cancelled',
  );
  await expect(page.getByText(/Cancelled .*: Duplicate order/)).toBeVisible();
  for (const action of ['Confirm', 'Edit', 'Put on hold', 'Cancel order']) {
    await expect(page.getByRole('button', { name: action, exact: true })).toHaveCount(0);
  }
});
