import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import {
  addToCart,
  callApi,
  choose,
  type Created,
  createProduct,
  expectAccessible,
  expectNoOverflow,
  lastMessage,
  refreshStorefront,
  setThemeCookie,
  signInAsSuperAdmin,
} from './support';

/**
 * Phase 11: from the cart to an order, online and with cash on delivery. The mock gateway
 * shows a page with a link per outcome. No worker runs here, so what the page learns about a
 * payment it learns by asking (webhooks and expiry are tested in the API's e2e suites).
 */
test.describe.configure({ mode: 'serial' });

const run = String(Date.now()).slice(-6);
/** A number per test: a number gets one code a minute. */
const phoneOf = (n: number) => ({ typed: `0306 ${n}${run}`, e164: `+92306${n}${run}` });
type Phone = ReturnType<typeof phoneOf>;

let stole: { id: string; variantId: string };

test.beforeAll(async ({ browser, request }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage();
  await signInAsSuperAdmin(page);
  const category = await callApi<Created>(page, 'POST', '/admin/categories', {
    nameEn: 'Silk stoles',
    nameUr: 'ریشمی اسٹول',
    slug: 'silk-stoles',
  });
  await callApi(page, 'POST', `/admin/categories/${category.id}/publish`, {
    version: category.version,
  });
  stole = await createProduct(
    page,
    {
      nameEn: 'Silk stole',
      nameUr: 'ریشمی اسٹول',
      slug: 'silk-stole',
      primaryCategoryId: category.id,
    },
    { price: 300_000, stock: 20 },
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

const summary = (page: Page) => page.getByRole('region', { name: 'Order summary' });
const thanks = (page: Page) => page.getByRole('heading', { name: /^Thank you! We have your/ });

async function fillDetails(page: Page, phone: Phone) {
  await page.getByLabel('Full name').fill('Bilal Ahmed');
  await page.getByLabel('Mobile number', { exact: true }).fill(phone.typed);
  await page.getByLabel('City').selectOption({ label: 'Lahore' });
  await page.getByLabel('Address', { exact: true }).fill('House 7, Street 9, Model Town');
}

/** The code we texted, on the step that asks for it. */
async function enterCode(page: Page, request: APIRequestContext, phone: Phone, button: string) {
  await expect(page.getByRole('heading', { name: 'Confirm your mobile number' })).toBeFocused();
  const { event, values } = await lastMessage(request, phone.e164);
  expect(event).toBe('OTP');
  await page.getByLabel('Code', { exact: true }).fill(values.code!);
  await page.getByRole('button', { name: button }).click();
}

/** Orders one stole as a guest and pays online; ends on the gateway's page. */
async function orderOnline(page: Page, request: APIRequestContext, phone: Phone) {
  await addToCart(page, 'silk-stole');
  await page.goto('/en/checkout');
  await fillDetails(page, phone);
  await expect(summary(page)).toContainText('Rs 3,200');
  await page.getByRole('button', { name: 'Place order and pay' }).click();
  await enterCode(page, request, phone, 'Confirm and pay');
  await expect(page).toHaveURL(/\/mock-gateway\//);
}

test('pays online, with a code to the phone first', async ({ page, request }) => {
  const phone = phoneOf(1);
  await addToCart(page, 'silk-stole');
  await page.getByRole('link', { name: 'View cart' }).click();
  await summary(page).getByRole('link', { name: 'Checkout' }).click();
  await expect(page).toHaveURL(/\/en\/checkout$/);
  await expect(summary(page)).toContainText('Choose a city');
  await expectAccessible(page);

  // What is missing gets the focus, not only a message far away.
  await page.getByRole('button', { name: 'Place order and pay' }).click();
  await expect(page.getByLabel('Full name')).toBeFocused();
  await expect(page.getByText('Required').first()).toBeVisible();
  await expectAccessible(page);

  await fillDetails(page, phone);
  await expect(summary(page)).toContainText('Rs 200');
  await expect(summary(page)).toContainText('Rs 3,200');
  await page.setViewportSize({ width: 360, height: 740 });
  await expectNoOverflow(page);

  await page.getByRole('button', { name: 'Place order and pay' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm your mobile number' })).toBeFocused();
  await expectAccessible(page);
  await expectNoOverflow(page);
  await page.getByLabel('Code', { exact: true }).fill('000000');
  await page.getByRole('button', { name: 'Confirm and pay' }).click();
  await expect(page.getByText('That code is wrong or has expired.')).toBeVisible();
  // Going back and on again does not ask for a second code.
  await page.getByRole('button', { name: 'Change the number' }).click();
  await expect(page.getByLabel('Address', { exact: true })).toHaveValue(/Model Town/);
  await page.getByRole('button', { name: 'Place order and pay' }).click();
  await enterCode(page, request, phone, 'Confirm and pay');

  await expect(page).toHaveURL(/\/mock-gateway\//);
  await page.getByRole('link', { name: 'Pay', exact: true }).click();
  await expect(thanks(page)).toBeVisible();
  await expect(page).toHaveURL(/\/en\/order\/ORD-\d{4}-\d{6}$/);
  await expect(page.getByText('Online · Paid')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Empty cart' })).toBeVisible();
  await expectAccessible(page);
  await expectNoOverflow(page);
});

test('pays online after a declined card', async ({ page, request }) => {
  await orderOnline(page, request, phoneOf(2));
  await page.getByRole('link', { name: 'Decline the card' }).click();
  await expect(page.getByText("The payment didn't go through")).toBeVisible();
  await expect(page.getByText(/^Pay by .+ to keep your items\./)).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Try again: pay Rs 3,200' }).click();
  await expect(page).toHaveURL(/\/mock-gateway\//);
  await page.getByRole('link', { name: 'Cancel and go back' }).click();
  await expect(page.getByText('You left the payment page before paying.')).toBeVisible();

  await page.getByRole('button', { name: 'Try again: pay Rs 3,200' }).click();
  await page.getByRole('link', { name: 'Pay', exact: true }).click();
  await expect(thanks(page)).toBeVisible();
  await expect(page.getByText('Online · Paid')).toBeVisible();
});

test('changes to cash on delivery after a declined card', async ({ page, request }) => {
  await orderOnline(page, request, phoneOf(3));
  await page.getByRole('link', { name: 'Decline the card' }).click();
  await expect(page.getByText('Cash on delivery adds Rs 50.')).toBeVisible();
  await page.getByRole('button', { name: 'Pay Rs 3,250 on delivery instead' }).click();
  await expect(thanks(page)).toBeVisible();
  await expect(page.getByText('Cash on delivery: have Rs 3,250 ready')).toBeVisible();
  await expect(page.getByText('Finish your payment')).toHaveCount(0);
});

test('orders with cash on delivery, tracks it, and cancels it', async ({
  page,
  request,
  browser,
}) => {
  const phone = phoneOf(4);
  await addToCart(page, 'silk-stole');
  await page.goto('/en/checkout');
  await fillDetails(page, phone);
  await page.getByLabel('Cash on delivery').check();
  await expect(summary(page)).toContainText('Cash on delivery fee');
  await expect(summary(page)).toContainText('Rs 3,250');
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await enterCode(page, request, phone, 'Confirm and place order');
  await expect(thanks(page)).toBeVisible();

  const orderNumber = /ORD-\d{4}-\d{6}/.exec(page.url())![0];
  const { event, values } = await lastMessage(request, phone.e164);
  expect(event).toBe('ORDER_CONFIRMATION');
  const link = values.link!;

  // Another browser: the link shows where the order is, but not whose it is.
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin });
  const tab = await other.newPage();
  await tab.goto(link);
  await expect(tab.getByRole('heading', { name: `Order ${orderNumber}` })).toBeVisible();
  await expect(tab.getByText('Please have Rs 3,250 ready for the courier.')).toBeVisible();
  await expect(tab.getByText('B***')).toBeVisible();
  const html = await tab.content();
  for (const secret of [phone.e164, 'Bilal', 'Ahmed', 'Model Town']) {
    expect(html).not.toContain(secret);
  }
  await expect(tab.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expectAccessible(tab);

  await tab.goto(`/en/order/${orderNumber}`);
  await expect(tab.getByText("We can't show this order here")).toBeVisible();
  await tab.getByRole('link', { name: 'Track an order' }).first().click();
  await expectAccessible(tab);
  await tab.getByLabel('Order number').fill(orderNumber.toLowerCase());
  await tab.getByLabel('Mobile number').fill(phoneOf(9).typed);
  await tab.getByRole('button', { name: 'Show my order' }).click();
  await expect(tab.getByText("We don't know an order with this number")).toBeVisible();
  await tab.getByLabel('Mobile number').fill(phone.typed);
  await tab.getByRole('button', { name: 'Show my order' }).click();
  await expect(tab).toHaveURL(new URL(link).pathname);

  await page.getByRole('button', { name: 'Cancel this order' }).click();
  await page.getByRole('button', { name: 'Cancel the order' }).click();
  await expect(page.getByText('Required')).toBeVisible();
  await page.getByLabel('Reason').selectOption({ label: 'I changed my mind' });
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Cancel the order' }).click();
  await expect(page.getByRole('list', { name: 'Progress' })).toContainText('Cancelled');
  await expect(page.getByRole('button', { name: 'Cancel this order' })).toHaveCount(0);
  expect((await lastMessage(request, phone.e164)).event).toBe('ORDER_CANCELLED');
  await tab.reload();
  await expect(tab.getByRole('list', { name: 'Progress' })).toContainText('Cancelled');
  await other.close();
});

test('needs no code from a customer with a confirmed number, in Urdu and dark', async ({
  page,
  request,
  baseURL,
}) => {
  const phone = phoneOf(5);
  await setThemeCookie(page.context(), baseURL!, 'dark');
  await page.goto('/en/login?next=/en/account/addresses');
  await page.getByLabel('Mobile number').fill(phone.typed);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(page.getByLabel('Code', { exact: true })).toBeVisible();
  const { values } = await lastMessage(request, phone.e164);
  await page.getByLabel('Code', { exact: true }).fill(values.code!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Add an address' }).click();
  await page.getByLabel("Recipient's name").fill('Sana Malik');
  await page.getByLabel('City').selectOption({ label: 'Lahore' });
  await page.getByLabel('Address', { exact: true }).fill('Flat 3, Block B, Johar Town');
  await page.getByRole('button', { name: 'Save address' }).click();
  await expect(page.getByText('Default', { exact: true })).toBeVisible();

  await addToCart(page, 'silk-stole');
  await page.goto('/ur/checkout');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByLabel('پورا نام')).toHaveValue('Sana Malik');
  await expect(page.getByText('اس نمبر کی تصدیق ہو چکی ہے۔')).toBeVisible();
  await expectAccessible(page);
  await page.getByLabel('کیش آن ڈیلیوری').check();
  await page.getByRole('button', { name: 'آرڈر کریں', exact: true }).click();
  await expect(page.getByRole('heading', { name: /^شکریہ!/ })).toBeVisible();
  await expectAccessible(page);

  const orderNumber = /ORD-\d{4}-\d{6}/.exec(page.url())![0];
  await page.goto('/en/account/orders');
  await expect(page.getByRole('article')).toContainText('Silk stole');
  await expectAccessible(page);
  await page.getByRole('link', { name: orderNumber }).click();
  await expect(page).toHaveURL(new RegExp(`/en/account/orders/${orderNumber}$`));
  await expect(page.getByText('Flat 3, Block B, Johar Town')).toBeVisible();
});

test('offers no cash on delivery to a blocked number', async ({ page, request, browser }) => {
  const phone = phoneOf(6);
  const admin = await browser.newPage();
  await signInAsSuperAdmin(admin);
  await admin.getByRole('navigation').getByText('Phone risk', { exact: true }).click();
  await expect(admin.getByRole('heading', { name: 'Phone risk' })).toBeVisible();
  await expectAccessible(admin);
  await admin.getByRole('button', { name: "Set a number's status" }).click();
  const form = admin.getByRole('dialog');
  await form.getByLabel('Mobile number').fill(phone.typed);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('Required', { exact: true })).toBeVisible();
  await expectAccessible(admin);
  await form.getByLabel('Reason').fill('Refused three parcels');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByText('Status saved')).toBeVisible();
  await choose(admin, admin.getByLabel('Status', { exact: true }), 'Blocked');
  await expect(admin.getByRole('row').filter({ hasText: phone.e164 })).toContainText(
    'Refused three parcels',
  );

  // Told only to whoever proves that the number is theirs.
  await addToCart(page, 'silk-stole');
  await page.goto('/en/checkout');
  await fillDetails(page, phone);
  await page.getByLabel('Cash on delivery').check();
  await page.getByRole('button', { name: 'Place order', exact: true }).click();
  await enterCode(page, request, phone, 'Confirm and place order');
  await expect(page.getByText("Cash on delivery isn't available for this order.")).toBeVisible();
  await expect(page.getByText('Not available for this mobile number.')).toBeVisible();
  await expect(page.getByLabel('Cash on delivery')).toBeDisabled();
  await page.getByLabel('Pay online').check();
  await page.getByRole('button', { name: 'Place order and pay' }).click();
  await expect(page).toHaveURL(/\/mock-gateway\//);
  await page.getByRole('link', { name: 'Pay', exact: true }).click();
  await expect(thanks(page)).toBeVisible();

  await admin.getByRole('searchbox', { name: 'Find a mobile number' }).fill(phone.typed);
  await admin.keyboard.press('Enter');
  await admin.getByRole('button', { name: `Change the status of ${phone.e164}` }).click();
  await form.getByText('Normal', { exact: true }).click();
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(admin.getByRole('row').filter({ hasText: phone.e164 })).toContainText('Normal');
  await admin.close();
});

test('says so when the cart sells out during the checkout', async ({ page, request, browser }) => {
  const phone = phoneOf(7);
  await addToCart(page, 'silk-stole');
  await page.goto('/en/checkout');
  await fillDetails(page, phone);
  await page.getByRole('button', { name: 'Place order and pay' }).click();
  await expect(page.getByRole('heading', { name: 'Confirm your mobile number' })).toBeFocused();

  const admin = await browser.newPage();
  await signInAsSuperAdmin(admin);
  const product = await callApi<Created & { variants: (Created & { sku: string })[] }>(
    admin,
    'GET',
    `/admin/products/${stole.id}`,
  );
  const [variant] = product.variants;
  await callApi(admin, 'POST', `/admin/products/${stole.id}/unpublish`, {
    version: product.version,
  });
  // The stock screen tells what is sold but still here.
  await admin.goto('/en/admin/inventory');
  await admin.getByRole('searchbox').fill(variant!.sku);
  await admin.keyboard.press('Enter');
  const row = admin.getByRole('row').filter({ hasText: variant!.sku });
  await expect(row).toHaveCount(1);
  const [stock, committed, onHand] = await Promise.all(
    [2, 3, 4].map(async (cell) => Number(await row.getByRole('cell').nth(cell).textContent())),
  );
  expect(committed).toBeGreaterThan(0);
  expect(onHand).toBe(stock! + committed!);
  await admin.close();

  await enterCode(page, request, phone, 'Confirm and pay');
  await expect(page.getByText("Something in your cart can't be ordered any more.")).toBeVisible();
  await expect(page.getByText('This item is no longer available.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('link', { name: 'Change the marked items in the cart' }).click();
  await expect(page).toHaveURL(/\/en\/cart$/);
});
