import { type APIRequestContext, expect, type Locator, type Page, test } from '@playwright/test';
import { expectAccessible, lastMessage, setThemeCookie } from './support';

/** Phase 9: customers sign up, sign in and look after their account. */

// The password resets use the accounts the earlier tests made.
test.describe.configure({ mode: 'serial' });

// Codes and links are limited per phone and address, so every test has its own.
const run = String(Date.now()).slice(-6);
const phoneOf = (n: number) => ({ typed: `030${n} 1${run}`, e164: `+9230${n}1${run}` });
const emailOf = (name: string) => `${name}-${run}@customers.test`;
const PASSWORD = 'a long customer passphrase';
const NEW_PASSWORD = 'an even longer customer passphrase';

async function enterCode(page: Page, request: APIRequestContext, e164: string) {
  await expect(page.getByLabel('Code', { exact: true })).toBeVisible();
  const { values } = await lastMessage(request, e164);
  await page.getByLabel('Code', { exact: true }).fill(values.code!);
}

async function signInWithCode(
  page: Page,
  request: APIRequestContext,
  phone: { typed: string; e164: string },
) {
  await page.getByLabel('Mobile number').fill(phone.typed);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await enterCode(page, request, phone.e164);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

async function signInWithPassword(page: Page, identifier: string, password: string) {
  await page.goto('/en/login');
  await page.getByRole('button', { name: 'Password', exact: true }).click();
  await page.getByLabel('Email or mobile number').fill(identifier);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

const profile = (page: Page) => page.getByRole('heading', { name: 'Profile', level: 1 });

test('signs up with a mobile code and keeps an address', async ({ page, request }) => {
  const phone = phoneOf(1);
  // The account asks for a sign-in and comes back to the page that was asked for.
  await page.goto('/en/account/addresses');
  await expect(page).toHaveURL(/\/en\/login\?next=/);
  await expectAccessible(page);

  await page.getByLabel('Mobile number').fill('042 111 222');
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(page.getByText('Enter a Pakistani mobile number')).toBeVisible();

  await page.getByLabel('Mobile number').fill(phone.typed);
  await page.getByRole('button', { name: 'Text me a code' }).click();
  await expect(page.getByRole('button', { name: /Send a new code in/ })).toBeDisabled();
  await expectAccessible(page);
  const { values } = await lastMessage(request, phone.e164);
  const wrong = values.code === '000000' ? '111111' : '000000';
  await page.getByLabel('Code', { exact: true }).fill(wrong);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('That code is wrong or has expired.')).toBeVisible();
  await page.getByLabel('Code', { exact: true }).fill(values.code!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page).toHaveURL(/\/en\/account\/addresses$/);
  await expect(page.getByText("You haven't saved any addresses yet.")).toBeVisible();
  await page.getByRole('button', { name: 'Add an address' }).click();
  await page.getByRole('button', { name: 'Save address' }).click();
  await expect(page.getByText('Required').first()).toBeVisible();
  await page.getByLabel("Recipient's name").fill('Ayesha Khan');
  await expect(page.getByLabel('Mobile number for the courier')).toHaveValue(phone.e164);
  await page.getByLabel('City').selectOption({ label: 'Lahore' });
  await page.getByLabel('Address', { exact: true }).fill('House 12, Street 4');
  await page.getByLabel('Name for this address').fill('Home');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Save address' }).click();

  const card = page.getByRole('article').filter({ hasText: 'House 12, Street 4' });
  await expect(card).toContainText('Lahore');
  await expect(card).toContainText('Default');
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Edit Home' }).click();
  await page.getByLabel('Area').fill('Gulberg');
  await page.getByRole('button', { name: 'Save address' }).click();
  await expect(card).toContainText('Gulberg');

  await page.getByRole('button', { name: 'Delete Home' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText("You haven't saved any addresses yet.")).toBeVisible();
});

test('changes the profile, adds a password and signs out', async ({ page, request }) => {
  const phone = phoneOf(2);
  await page.goto('/en/login');
  await signInWithCode(page, request, phone);
  await expect(profile(page)).toBeVisible();
  await expect(page.getByText(phone.e164)).toBeVisible();

  await page.getByLabel('Full name').fill('Bilal Ahmed');
  await page.getByLabel('Language of messages').selectOption('ur');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();

  await page.getByRole('button', { name: 'Add a password' }).click();
  await page.getByLabel('New password').fill(PASSWORD);
  await page.getByLabel('Repeat the password').fill(PASSWORD);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByText('Your password is saved.')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Full name')).toHaveValue('Bilal Ahmed');
  await expect(page.getByLabel('Language of messages')).toHaveValue('ur');

  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/en$/);
  await page.goto('/en/account');
  await expect(page).toHaveURL(/\/en\/login/);

  await signInWithPassword(page, phone.typed, 'not the right password');
  await expect(page.getByText('The email, mobile number or password is incorrect.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(profile(page)).toBeVisible();
});

test('signs up by email and proves the address', async ({ page, request }) => {
  const email = emailOf('sana');
  await page.goto('/en/register');
  await expectAccessible(page);
  await page.getByLabel('Full name').fill('Sana Malik');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Repeat the password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByText(email)).toBeVisible();

  const verify = await lastMessage(request, email);
  expect(verify.event).toBe('EMAIL_VERIFY');
  await page.goto(verify.values.link!);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  // Not signed in: only somebody with the password can finish.
  await page.getByLabel('Password', { exact: true }).fill('not the right password');
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByText('The password is incorrect.')).toBeVisible();
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByRole('heading', { name: 'Email confirmed' })).toBeVisible();
  await page.getByRole('link', { name: 'Go to my account' }).click();
  await expect(page.getByLabel('Full name')).toHaveValue('Sana Malik');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/en$/);

  // The link works once.
  await page.goto(verify.values.link!);
  await page.getByRole('button', { name: 'Confirm email' }).click();
  await expect(page.getByRole('heading', { name: "This link doesn't work" })).toBeVisible();
});

/** Asks for a reset; one phone or address gets one message a minute, whatever it is for. */
async function requestReset(page: Page, identifier: string, sent: Locator) {
  await page.goto('/en/forgot-password');
  await page.getByLabel('Email or mobile number').fill(identifier);
  await expect(async () => {
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(sent).toBeVisible({ timeout: 2000 });
  }).toPass({ intervals: [1000, 5000], timeout: 75_000 });
}

test('resets a password with a mobile code', async ({ page, request }) => {
  test.setTimeout(120_000);
  const phone = phoneOf(2);
  await page.goto('/en/forgot-password');
  await expectAccessible(page);
  await page.getByLabel('Email or mobile number').fill(phone.typed);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/Please wait \d+ seconds? before trying again/)).toBeVisible();

  await requestReset(page, phone.typed, page.getByLabel('Code', { exact: true }));
  await enterCode(page, request, phone.e164);
  await page.getByLabel('New password').fill(NEW_PASSWORD);
  await page.getByLabel('Repeat the password').fill(NEW_PASSWORD);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible();

  await signInWithPassword(page, phone.typed, NEW_PASSWORD);
  await expect(profile(page)).toBeVisible();
});

test('resets a password with an emailed link', async ({ page, request }) => {
  test.setTimeout(120_000);
  const email = emailOf('sana');
  await requestReset(page, email, page.getByText('a reset link is on its way'));
  const { event, values } = await lastMessage(request, email);
  expect(event).toBe('PASSWORD_RESET');
  await page.goto(values.link!);
  await expectAccessible(page);
  await page.getByLabel('New password').fill(NEW_PASSWORD);
  await page.getByLabel('Repeat the password').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Save password' }).click();
  await expect(page.getByRole('heading', { name: 'Password changed' })).toBeVisible();

  await signInWithPassword(page, email, NEW_PASSWORD);
  await expect(page.getByLabel('Full name')).toHaveValue('Sana Malik');
});

test('shows a broken reset link and a way to a new one', async ({ page }) => {
  await page.goto('/en/reset-password');
  await expect(page.getByRole('heading', { name: "This link doesn't work" })).toBeVisible();
  await page.getByRole('link', { name: 'Request a new link' }).click();
  await expect(page).toHaveURL(/\/en\/forgot-password$/);
});

test('works in Urdu and in the dark theme', async ({ page, request, baseURL }) => {
  const phone = phoneOf(4);
  await setThemeCookie(page.context(), baseURL!, 'dark');
  await page.goto('/ur/login');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expectAccessible(page);
  await page.getByLabel('موبائل نمبر').fill(phone.typed);
  await page.getByRole('button', { name: 'مجھے کوڈ بھیجیں' }).click();
  await expect(page.getByLabel('کوڈ', { exact: true })).toBeVisible();
  const { values } = await lastMessage(request, phone.e164);
  await page.getByLabel('کوڈ', { exact: true }).fill(values.code!);
  await page.getByRole('button', { name: 'سائن اِن', exact: true }).click();
  await expect(page).toHaveURL(/\/ur\/account$/);
  await expect(page.getByRole('heading', { name: 'پروفائل', level: 1 })).toBeVisible();
  await expect(page.getByLabel('پیغامات کی زبان')).toHaveValue('ur');
  await expectAccessible(page);
});
