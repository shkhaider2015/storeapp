import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import {
  callApi,
  choose,
  type Created,
  createProduct,
  expectAccessible,
  hireStaff,
  placeCodOrder,
  refreshStorefront,
  signInAsSuperAdmin,
} from './support';

/**
 * Phase 13: an order goes through the warehouse, with a different person at each stage.
 * No worker runs here: the courier's city list is never fetched (Lahore is allowed by hand),
 * and `test/shipments/run` does the worker's part of a booking.
 */
test.describe.configure({ mode: 'serial' });

const run = String(Date.now()).slice(-6);
let staff: Record<'picker' | 'verifier' | 'packer', { email: string; password: string }>;
let courierId: string;
let coveragePath: string;
let sku: string;

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await signInAsSuperAdmin(page);
  const category = await callApi<Created>(page, 'POST', '/admin/categories', {
    nameEn: 'Wool caps',
    nameUr: 'اونی ٹوپیاں',
    slug: 'wool-caps',
  });
  await callApi(page, 'POST', `/admin/categories/${category.id}/publish`, {
    version: category.version,
  });
  const product = await createProduct(
    page,
    { nameEn: 'Wool cap', nameUr: 'اونی ٹوپی', slug: 'wool-cap', primaryCategoryId: category.id },
    { price: 100_000, stock: 20 },
  );
  const { variants } = await callApi<{ variants: { sku: string }[] }>(
    page,
    'GET',
    `/admin/products/${product.id}`,
  );
  sku = variants[0]!.sku;

  const couriers = await callApi<{ id: string; code: string }[]>(page, 'GET', '/admin/couriers');
  courierId = couriers.find((courier) => courier.code === 'MOCK')!.id;
  const cities = await callApi<{ id: string }[]>(page, 'GET', '/admin/cities?search=Lahore');
  coveragePath = `/admin/couriers/${courierId}/coverage/${cities[0]!.id}`;
  await callApi(page, 'PUT', coveragePath, { override: 'ALLOW', reason: 'No list fetched' });

  staff = {
    picker: await hireStaff(page, request, 'PICKER', 'Parveen Picker'),
    verifier: await hireStaff(page, request, 'VERIFIER', 'Vaqar Verifier'),
    packer: await hireStaff(page, request, 'PACKER', 'Pervez Packer'),
  };
  await page.close();
  await refreshStorefront(request);
});

test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await signInAsSuperAdmin(page);
  await callApi(page, 'PUT', coveragePath, { override: null, reason: null });
  await page.close();
});

/** Staff who only work in the warehouse start at their queue. */
async function signIn(page: Page, who: keyof typeof staff, stage: string): Promise<void> {
  await page.goto('/en/admin/login');
  await page.getByLabel('Email').fill(staff[who].email);
  await page.getByLabel('Password').fill(staff[who].password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(new RegExp(`/en/admin/fulfillment/${stage}$`));
}

let orders = 0;

/**
 * An order for two caps, confirmed with the mock courier. Each from another phone: a new
 * code for the same one takes a minute.
 */
async function confirmedOrder(admin: Page, shop: Page, request: APIRequestContext) {
  const prefix = 308 + orders++;
  const phone = { typed: `0${prefix} 1${run}`, e164: `+92${prefix}1${run}` };
  const number = await placeCodOrder(shop, request, 'wool-cap', phone, 2);
  const [order] = await callApi<Created[]>(admin, 'POST', '/admin/orders/search', { q: number });
  const { id } = order!;
  const { version } = await callApi<Created>(admin, 'GET', `/admin/orders/${id}`);
  await callApi(admin, 'POST', `/admin/orders/${id}/confirm`, { courierId, version, note: 'ok' });
  return { id, number };
}

async function runWorker(request: APIRequestContext, rejects?: string): Promise<void> {
  const response = await request.post('/api/v1/test/shipments/run', { data: { rejects } });
  expect(response.status()).toBe(200);
}

test('picks, sends back, picks again, checks, packs and books an order', async ({
  browser,
  request,
}) => {
  test.setTimeout(240_000);
  const [admin, shop, picker, verifier, packer] = (await Promise.all(
    Array.from({ length: 5 }, () => browser.newPage()),
  )) as [Page, Page, Page, Page, Page];
  await signInAsSuperAdmin(admin);
  const order = await confirmedOrder(admin, shop, request);
  await shop.close();
  const all = new RegExp(`^${sku}: all`);

  // Picked with a scanner.
  await signIn(picker, 'picker', 'pick');
  await expectAccessible(picker);
  await picker.getByRole('button', { name: `Take ${order.number}` }).click();
  const scan = picker.getByLabel('Scan or type a barcode or SKU');
  await expect(scan).toBeFocused();
  await scan.fill('NOT-HERE');
  await scan.press('Enter');
  await expect(picker.getByText('NOT-HERE is not in this order')).toBeVisible();
  for (const checked of [1, 2]) {
    await scan.fill(sku.toLowerCase());
    await scan.press('Enter');
    await expect(picker.getByText(`${sku}: ${checked} of 2`)).toBeVisible();
  }
  await expectAccessible(picker);
  await picker.getByRole('button', { name: 'Everything is picked' }).click();
  await expect(picker.getByText('Picked: it goes to the check')).toBeVisible();

  // The check finds a wrong item.
  await signIn(verifier, 'verifier', 'verify');
  await verifier.getByRole('button', { name: `Take ${order.number}` }).click();
  await verifier.getByRole('button', { name: 'Something is wrong' }).click();
  const mismatch = verifier.getByRole('dialog', { name: 'What is wrong?' });
  await choose(verifier, mismatch.getByLabel(`What is wrong with ${sku}`), 'Wrong item');
  await mismatch.getByLabel('Note for the picker').fill('These are the blue ones');
  await expectAccessible(verifier);
  await mismatch.getByRole('button', { name: 'Send back' }).click();
  await expect(verifier.getByText('Sent back to be picked again')).toBeVisible();

  // Its picker has it again, and sees what was wrong.
  await picker.reload();
  await expect(picker.getByText('Sent back by the check')).toBeVisible();
  await picker.getByRole('link', { name: `Continue ${order.number}` }).click();
  await expect(picker.getByText('These are the blue ones')).toBeVisible();
  await expect(picker.getByText('Last time: Wrong item')).toBeVisible();
  await picker.getByRole('checkbox', { name: all }).check();
  await picker.getByRole('button', { name: 'Everything is picked' }).click();
  await expect(picker.getByText('Picked: it goes to the check')).toBeVisible();

  // Now it is right.
  await verifier.reload();
  await verifier.getByRole('button', { name: `Take ${order.number}` }).click();
  await verifier.getByRole('checkbox', { name: all }).check();
  await verifier.getByRole('button', { name: 'Everything is right' }).click();
  await expect(verifier.getByText('Checked: it goes to packing')).toBeVisible();

  // Packed; the courier refuses.
  await signIn(packer, 'packer', 'pack');
  await packer.getByRole('button', { name: `Take ${order.number}` }).click();
  await expect(packer.getByText('House 3, Street 8, Garden Town, Lahore')).toBeVisible();
  const parcel = packer.getByRole('group', { name: 'Parcel 1' });
  await packer.getByRole('button', { name: 'Book the courier' }).click();
  await expect(parcel.getByText('Required').first()).toBeVisible();
  for (const [size, value] of [
    ['Weight', '400'],
    ['Length', '30'],
    ['Width', '20'],
    ['Height', '10'],
  ] as const) {
    await parcel.getByLabel(size).fill(value);
  }
  await expectAccessible(packer);
  await packer.getByRole('button', { name: 'Book the courier' }).click();
  await expect(packer.getByText('Asking the courier…')).toBeVisible();
  await runWorker(request, 'Consignee phone not accepted');
  await expect(packer.getByText('The booking failed')).toBeVisible();
  await expect(packer.getByText('Consignee phone not accepted')).toBeVisible();

  // The office tries again.
  await admin.getByRole('link', { name: 'Shipments' }).first().click();
  const failed = admin.getByRole('row', { name: new RegExp(order.number) });
  await expect(failed).toContainText('Consignee phone not accepted');
  await expectAccessible(admin);
  await failed.getByRole('button', { name: `Try again: ${order.number}` }).click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Book again' }).click();
  await expect(admin.getByText('The courier is being asked again')).toBeVisible();
  await expect(failed).toHaveCount(0);
  await runWorker(request);

  // The packer's screen follows; the papers open to be printed.
  await expect(packer.getByText(/^Booked: /)).toBeVisible({ timeout: 20_000 });
  for (const paper of ['Label', 'Invoice', 'Packing slip']) {
    const [, response] = await Promise.all([
      packer.waitForEvent('popup'),
      packer.waitForResponse((r) => /\/(label|documents\/[a-z-]+)(\?|$)/.test(r.url())),
      packer.getByRole('button', { name: paper, exact: true }).click(),
    ]);
    expect(response.status(), paper).toBe(200);
    expect(response.headers()['content-type'], paper).toBe('application/pdf');
  }
  await expectAccessible(packer);
  await packer.getByRole('button', { name: 'Mark ready' }).click();
  await expect(packer.getByText('Ready for the courier')).toBeVisible();

  // The office sees who did what.
  await admin.goto(`/en/admin/orders/${order.id}`);
  await expect(admin.getByRole('heading', { name: new RegExp(order.number) })).toContainText(
    'Ready',
  );
  for (const name of ['Parveen Picker', 'Vaqar Verifier', 'Pervez Packer']) {
    await expect(admin.getByText(name).first()).toBeVisible();
  }
  await expectAccessible(admin);
  await Promise.all([admin, picker, verifier, packer].map((page) => page.close()));
});

test('holds an order with a missing item until the office decides', async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(120_000);
  await signInAsSuperAdmin(page);
  const shop = await browser.newPage();
  const order = await confirmedOrder(page, shop, request);
  await shop.close();

  await page.goto('/en/admin/fulfillment');
  await expect(page).toHaveURL(/\/fulfillment\/pick$/);
  await page.getByRole('button', { name: `Take ${order.number}` }).click();
  await page.getByRole('button', { name: `Report a problem with ${sku}` }).click();
  const issue = page.getByRole('dialog', { name: `Problem with ${sku}` });
  await issue.getByLabel('Not on the shelf').check();
  await issue.getByRole('button', { name: 'Report' }).click();
  await expect(page.getByText('Reported. The order is on hold now.')).toBeVisible();

  await page.goto(`/en/admin/orders/${order.id}`);
  const heading = page.getByRole('heading', { name: new RegExp(order.number) });
  await expect(heading).toContainText('On hold');
  // Only the decision goes on.
  await expect(page.getByRole('button', { name: 'Release hold' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Decide' }).click();
  const decide = page.getByRole('dialog');
  await decide.getByLabel('It was found: go on picking').check();
  await expectAccessible(page);
  await decide.getByRole('button', { name: 'Save decision' }).click();
  await expect(page.getByText('Decision saved')).toBeVisible();
  await expect(heading).toContainText('Picking');

  // The same person goes on, and cannot check their own work.
  await page.goto('/en/admin/fulfillment/pick');
  await page.getByRole('link', { name: `Continue ${order.number}` }).click();
  await page.getByRole('checkbox', { name: new RegExp(`^${sku}: all`) }).check();
  await page.getByRole('button', { name: 'Everything is picked' }).click();
  await expect(page.getByText('Picked: it goes to the check')).toBeVisible();
  await page.getByRole('tab', { name: 'Checking' }).click();
  const row = page.getByRole('row', { name: new RegExp(order.number) });
  await expect(row).toContainText('You did the other half of this check');
  await expect(row.getByRole('button')).toHaveCount(0);
});
