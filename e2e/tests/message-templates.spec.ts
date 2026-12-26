import { expect, test } from '@playwright/test';
import { expectAccessible, signInAsSuperAdmin } from './support';

/** Phase 9: the super admin edits the texts customers get. */
test('edits and previews a message template', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await page.getByRole('menuitem', { name: 'Message templates' }).click();
  await expect(page.getByRole('heading', { name: 'Message templates' })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Edit Sign-in code, SMS, English' }).click();
  const form = page.getByRole('dialog');
  const text = form.getByLabel('Text');
  await expect(form.getByRole('switch')).toBeDisabled();

  await text.fill('Your code is on its way');
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(form.getByText('Use only the placeholders listed below')).toBeVisible();

  await text.fill('{{code}} is your {{brand}} code, good for {{minutes}} minutes.');
  await form.getByRole('button', { name: 'Preview' }).click();
  const preview = form.getByRole('region', { name: 'Preview' });
  await expect(preview).toContainText('123456 is your');
  await expect(preview).toContainText('billed as 1 SMS');
  await expectAccessible(page);
  await form.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('Changes saved')).toBeVisible();
  await expect(form).toBeHidden();

  await page.getByRole('button', { name: 'Edit Confirm email address, Email, اردو' }).click();
  await form.getByRole('button', { name: 'Preview' }).click();
  await expect(
    form.frameLocator('iframe').getByText('https://example.com/link').first(),
  ).toBeVisible();
});
