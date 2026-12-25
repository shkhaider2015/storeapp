import { expect, test } from '@playwright/test';
import { PNG } from 'pngjs';
import { signInAsSuperAdmin } from './support';

const TEN_MB = 10 * 1024 * 1024;

/** A valid 700 x 700 PNG, padded after its end to `bytes`. */
function png(bytes = 0): Buffer {
  const file = PNG.sync.write(new PNG({ width: 700, height: 700 }));
  return Buffer.concat([file, Buffer.alloc(Math.max(0, bytes - file.length))]);
}

/**
 * Uploading through the real page and the Next.js proxy. No worker runs in this suite, so
 * images stay "processing"; apps/api/test/media.e2e-spec.ts covers the finished sizes.
 */
test('uploads a category image, refuses bad files, and removes it', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await page.goto('/en/admin/catalog/categories');
  await page.getByRole('button', { name: 'New category' }).click();
  const form = page.getByRole('dialog', { name: 'New category' });
  await form.getByLabel('Name (English)').fill('Pictured');
  const input = form.locator('input[type="file"]');
  const upload = (name: string, buffer: Buffer) =>
    input.setInputFiles({ name, mimeType: 'image/png', buffer });

  await upload('fake.png', Buffer.from('not an image'));
  await expect(form.getByText("This file isn't a JPEG, PNG or WebP image")).toBeVisible();
  await upload('huge.png', png(TEN_MB + 1));
  await expect(form.getByText("That's too large to upload.")).toBeVisible();

  // With the form around it the body is over 10 MB, where Next's proxy would cut it off.
  await upload('almost-10-mb.png', png(TEN_MB - 100));
  await expect(form.getByText('Preparing sizes… You can save now.')).toBeVisible();
  await expect(form.getByRole('alert')).toHaveCount(0);
  await form.getByRole('button', { name: 'Create category' }).click();
  await expect(form).toBeHidden();

  const row = page.getByRole('row').filter({ has: page.getByText('pictured', { exact: true }) });
  await row.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit category' });
  await expect(edit.getByRole('button', { name: 'Replace' })).toBeVisible();
  await edit.getByRole('button', { name: 'Remove image' }).click();
  await expect(edit.getByRole('button', { name: 'Choose an image' })).toBeVisible();
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  await row.getByRole('button', { name: 'Edit' }).click();
  await expect(edit.getByRole('button', { name: 'Choose an image' })).toBeVisible();
});
