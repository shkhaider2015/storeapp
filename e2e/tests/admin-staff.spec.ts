import { expect, type Page, test } from '@playwright/test';
import { SUPER_ADMIN } from './support';

/**
 * Phase 4 "done when": an admin can sign in and manage staff. Runs in order on one
 * database: the seeded super admin signs in with the temporary password, must change it,
 * then invites, edits, deactivates and reactivates a staff member, creates a role,
 * saves a setting, finds it in the audit log and signs out.
 */
test.describe.configure({ mode: 'serial' });

async function openSection(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: 'Admin sections' })
    .getByRole('link', { name })
    .click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

test('admin pages send signed-out visitors to sign in, keeping the destination', async ({
  page,
}) => {
  await page.goto('/en/admin/staff');
  await expect(page).toHaveURL(/\/en\/admin\/login\?next=%2Fen%2Fadmin%2Fstaff$/);
  await expect(page.getByRole('heading', { name: 'Staff sign in' })).toBeVisible();
});

test('wrong password shows a translated error, not the server message', async ({ page }) => {
  await page.goto('/en/admin/login');
  await page.getByLabel('Email').fill(SUPER_ADMIN.email);
  await page.getByLabel('Password').fill('not the password at all');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'The email or password is incorrect.' }),
  ).toBeVisible();
});

test('super admin signs in, changes the temporary password and manages staff', async ({ page }) => {
  await page.goto('/en/admin/staff');
  await page.getByLabel('Email').fill(SUPER_ADMIN.email);
  await page.getByLabel('Password').fill(SUPER_ADMIN.temporaryPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();

  // A temporary password must be replaced before anything else.
  await expect(page).toHaveURL(/\/en\/admin\/change-password$/);
  await page.getByLabel('Current password').fill(SUPER_ADMIN.temporaryPassword);
  await page.getByLabel('New password', { exact: true }).fill(SUPER_ADMIN.newPassword);
  await page.getByLabel('Repeat the new password').fill(SUPER_ADMIN.newPassword);
  await page.getByRole('button', { name: 'Change password' }).click();
  await expect(page).toHaveURL(/\/en\/admin$/);
  await expect(page.getByRole('heading', { name: 'Welcome, E2E Super Admin' })).toBeVisible();

  // Invite
  await openSection(page, 'Staff');
  await page.getByRole('button', { name: 'Invite staff' }).click();
  const invite = page.getByRole('dialog', { name: 'Invite staff' });
  await invite.getByLabel('Full name').fill('Ayesha Picker');
  await invite.getByLabel('Email').fill('ayesha.picker@e2e.test');
  await invite.getByLabel('Roles').click();
  await page.locator('.ant-select-item-option', { hasText: /^Picker$/ }).click();
  await invite.getByRole('button', { name: 'Send invite' }).click();
  await expect(page.getByText('Invite sent')).toBeVisible();
  await expect(page.getByRole('row', { name: /Ayesha Picker/ })).toContainText('Invited');

  // Edit
  await page
    .getByRole('row', { name: /Ayesha Picker/ })
    .getByRole('button', { name: 'Edit' })
    .click();
  const edit = page.getByRole('dialog', { name: 'Edit staff member' });
  await edit.getByLabel('Full name').fill('Ayesha Khan');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();
  const row = page.getByRole('row', { name: /Ayesha Khan/ });
  await expect(row).toContainText('Picker');

  // Deactivate, then reactivate (never accepted the invite, so back to Invited)
  await row.getByRole('button', { name: 'Deactivate' }).click();
  await page.locator('.ant-popconfirm').getByRole('button', { name: 'Deactivate' }).click();
  await expect(row).toContainText('Deactivated');
  await row.getByRole('button', { name: 'Reactivate' }).click();
  await expect(row).toContainText('Invited');

  // The super admin can't deactivate themselves (the button isn't offered).
  const self = page.getByRole('row', { name: /E2E Super Admin/ });
  await expect(self.getByRole('button', { name: 'Deactivate' })).toHaveCount(0);
});

test('super admin creates a role, saves a setting and sees both in the audit log', async ({
  page,
}) => {
  await page.goto('/en/admin/login');
  await page.getByLabel('Email').fill(SUPER_ADMIN.email);
  await page.getByLabel('Password').fill(SUPER_ADMIN.newPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, E2E Super Admin' })).toBeVisible();

  await openSection(page, 'Roles');
  await page.getByRole('button', { name: 'New role' }).click();
  const role = page.getByRole('dialog', { name: 'New role' });
  await role.getByLabel('Code').fill('e2e_packing_lead');
  await expect(role.getByLabel('Code')).toHaveValue('E2E_PACKING_LEAD');
  await role.getByLabel('Name', { exact: true }).fill('Packing lead');
  await role.getByLabel('Pack and book parcels').check();
  await expect(role.getByLabel('Manage staff')).toBeDisabled();
  await role.getByRole('button', { name: 'Create role' }).click();
  await expect(page.getByRole('row', { name: /Packing lead/ })).toContainText('1 permission');

  // Settings survive between runs (setup resets staff and roles only): use a new amount.
  const paisa = 10_000 + (Date.now() % 90_000);
  const rupees = `${Math.floor(paisa / 100)}.${String(paisa % 100).padStart(2, '0')}`;
  const shown = paisa % 100 === 0 ? String(paisa / 100) : rupees;
  await openSection(page, 'Settings');
  await page.getByLabel('Default shipping fee (Rs)').fill(rupees);
  await page.getByRole('tabpanel').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Default shipping fee (Rs)')).toHaveValue(shown);

  await openSection(page, 'Audit log');
  await expect(page.getByRole('cell', { name: 'role.create' }).first()).toBeVisible();
  await page
    .getByRole('cell', { name: /^store_settings/ })
    .first()
    .click();
  const detail = page.getByRole('dialog', { name: 'Audit entry' });
  await expect(detail.getByRole('cell', { name: 'defaultShippingFee' })).toBeVisible();
  await expect(detail.getByRole('cell', { name: String(paisa) })).toBeVisible();
  await page.keyboard.press('Escape');

  // Sign out ends the session: admin pages ask to sign in again.
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);
  await page.goto('/en/admin/roles');
  await expect(page).toHaveURL(/\/en\/admin\/login\?next=/);
});

test('admin sign-in works in Urdu, right to left', async ({ page }) => {
  await page.goto('/ur/admin/login');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: 'عملے کا سائن اِن' })).toBeVisible();
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page).toHaveURL(/\/en\/admin\/login$/);
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});
