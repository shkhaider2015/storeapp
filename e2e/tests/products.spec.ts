import { expect, type Locator, type Page, test } from '@playwright/test';
import { PNG } from 'pngjs';
import { callApi, signInAsSuperAdmin } from './support';

/**
 * Phase 7: a product from draft to published, with its variants, pictures and stock. The
 * category and its attributes are made through the API: catalog.spec.ts covers their screens.
 */
test.describe.configure({ mode: 'serial' });

const ENGLISH = '(English)';
const URDU = '(اردو)';

interface Created {
  id: string;
  version: number;
}

/** A category whose products come in shades and fits, and must say what cloth they are. */
async function prepareCategory(page: Page) {
  const attribute = async (code: string, nameEn: string, nameUr: string, values: string[][]) => {
    const { id } = await callApi<Created>(page, 'POST', '/admin/attributes', {
      code,
      type: 'SELECT',
      nameEn,
      nameUr,
      filterDisplay: 'CHECKBOX',
      isActive: true,
    });
    for (const [labelEn, labelUr] of values) {
      await callApi(page, 'POST', `/admin/attributes/${id}/values`, {
        code: labelEn!.toLowerCase(),
        labelEn,
        labelUr,
        isActive: true,
      });
    }
    return id;
  };
  const shade = await attribute('kurta_shade', 'Shade', 'شیڈ', [
    ['Ivory', 'ہاتھی دانت'],
    ['Maroon', 'میرون'],
  ]);
  const fit = await attribute('kurta_fit', 'Fit', 'فٹ', [
    ['Slim', 'سلم'],
    ['Regular', 'ریگولر'],
  ]);
  const cloth = await attribute('kurta_cloth', 'Cloth', 'کپڑا', [['Linen', 'لینن']]);
  const category = await callApi<Created>(page, 'POST', '/admin/categories', {
    nameEn: 'Kurtas',
    nameUr: 'کرتے',
    slug: 'kurtas',
    isReturnable: true,
  });
  const assigned = (attributeId: string, role: string) => ({
    attributeId,
    role,
    isRequired: true,
    isFilterable: true,
  });
  await callApi(page, 'PUT', `/admin/categories/${category.id}/attributes`, {
    version: category.version,
    attributes: [
      assigned(shade, 'VARIANT'),
      assigned(fit, 'VARIANT'),
      assigned(cloth, 'SPECIFICATION'),
    ],
  });
}

async function openSection(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: 'Admin sections' })
    .getByRole('link', { name })
    .click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

async function openProduct(page: Page) {
  await openSection(page, 'Products');
  await page.getByRole('link', { name: 'Linen kurta' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Linen kurta' })).toBeVisible();
}

async function choose(page: Page, select: Locator, ...options: string[]) {
  await select.click();
  for (const option of options) {
    await page
      .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
      .getByText(option, { exact: true })
      .click();
  }
}

test('takes a product from draft to published', async ({ page }) => {
  test.setTimeout(180_000);
  await signInAsSuperAdmin(page);
  await prepareCategory(page);
  await openSection(page, 'Products');

  await page.getByRole('button', { name: 'New product' }).click();
  const form = page.getByRole('dialog', { name: 'New product' });
  await form.getByLabel(`Name ${ENGLISH}`).fill('Linen kurta');
  await expect(form.getByLabel('Web address name')).toHaveValue('linen-kurta');
  await form.getByRole('button', { name: 'Create product' }).click();
  await expect(form.getByText('Required')).toHaveCount(1);
  await choose(page, form.getByLabel('Main category'), 'Kurtas');
  await form.getByRole('button', { name: 'Create product' }).click();

  // The new product's page says what is left to do, and where.
  await expect(page.getByRole('heading', { level: 2, name: 'Linen kurta' })).toBeVisible();
  const todo = page.getByRole('alert').filter({ hasText: 'Before this product can be published' });
  await expect(todo.getByRole('listitem')).toHaveCount(5);
  const publish = page.getByRole('button', { name: 'Publish', exact: true });
  await expect(publish).toBeDisabled();

  await page.getByLabel(`Name ${URDU}`).fill('لینن کرتا');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(todo).not.toContainText('Add the Urdu text');

  await todo.getByRole('button', { name: 'Open Specifications' }).click();
  await choose(page, page.getByLabel('Cloth'), 'Linen');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save specifications' }).click();
  await expect(todo).not.toContainText('Cloth');

  await todo.getByRole('button', { name: 'Open Variants' }).first().click();
  await choose(page, page.getByLabel('Choices'), 'Shade', 'Fit');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Save choices' }).click();
  await expect(todo.getByRole('listitem')).toHaveCount(1);

  await page.getByRole('button', { name: 'Add variants' }).click();
  const drawer = page.getByRole('dialog', { name: 'Add variants' });
  await drawer.getByRole('button', { name: 'Choose all values of Shade' }).click();
  await drawer.getByRole('button', { name: 'Choose all values of Fit' }).click();
  await drawer.getByRole('button', { name: 'Show combinations' }).click();
  await expect(drawer.getByLabel('SKU: Ivory / Slim')).toHaveValue('LINEN-KURTA-IVORY-SLIM');
  await drawer.getByRole('checkbox', { name: 'Create Maroon / Regular' }).uncheck();
  // Nothing has a price yet.
  await drawer.getByRole('button', { name: 'Create 3 variants' }).click();
  await expect(drawer.getByText('Required')).toHaveCount(3);
  await drawer.getByLabel('Price (Rs) for all rows', { exact: true }).fill('3500');
  await drawer.getByLabel('Stock for all rows').fill('5');
  await drawer.getByRole('button', { name: 'Apply to all' }).click();
  await drawer.getByLabel('Price (Rs): Maroon / Slim', { exact: true }).fill('3750.50');
  await drawer.getByRole('button', { name: 'Create 3 variants' }).click();
  await expect(drawer).toBeHidden();
  await expect(page.getByRole('row', { name: /Maroon \/ Slim/ })).toContainText('Rs 3,750.50');

  await expect(todo).toHaveCount(0);
  await publish.click();
  await expect(page.getByText('Product published')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unpublish' })).toBeVisible();
});

test('edits, disables and adds variants', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await openProduct(page);
  await page.getByRole('tab', { name: 'Variants' }).click();

  // An old price must be higher than the new one.
  await page.getByRole('button', { name: 'Edit Ivory / Slim' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit Ivory / Slim' });
  await edit.getByLabel('Old price (Rs)').fill('3000');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit.getByText('Must be higher than the price')).toBeVisible();
  await edit.getByLabel('Old price (Rs)').fill('4000');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  const slim = page.getByRole('row', { name: /Ivory \/ Slim/ });
  await expect(slim.locator('del')).toHaveText('Rs 4,000');

  await page.getByRole('checkbox', { name: 'Select all variants' }).check();
  await expect(page.getByText('3 variants selected')).toBeVisible();
  await page.getByRole('button', { name: 'Edit selected' }).click();
  const bulk = page.getByRole('dialog', { name: 'Edit 3 variants' });
  await expect(bulk.getByRole('button', { name: 'Save' })).toBeDisabled();
  await bulk.getByLabel('Price (Rs)', { exact: true }).fill('3600');
  await bulk.getByRole('button', { name: 'Save' }).click();
  await expect(bulk).toBeHidden();
  await expect(page.getByRole('row', { name: /Rs 3,600/ })).toHaveCount(3);

  // A published product keeps at least one variant for sale.
  await page.getByRole('button', { name: 'Disable', exact: true }).click();
  await expect(page.getByText('Something needed for publishing is missing.')).toBeVisible();
  await page.getByRole('button', { name: 'Disable: Ivory / Slim' }).click();
  await expect(slim).toContainText('Disabled');

  await page.getByRole('button', { name: 'Delete Ivory / Slim' }).click();
  await page.getByRole('tooltip').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('There is still stock. Bring it to zero first.')).toBeVisible();

  // The generator knows which combinations exist.
  await page.getByRole('button', { name: 'Add variants' }).click();
  const drawer = page.getByRole('dialog', { name: 'Add variants' });
  await drawer.getByRole('button', { name: 'Choose all values of Shade' }).click();
  await drawer.getByRole('button', { name: 'Choose all values of Fit' }).click();
  await drawer.getByRole('button', { name: 'Show combinations' }).click();
  await expect(drawer.getByText('Already added')).toHaveCount(3);
  await expect(drawer.getByRole('button', { name: 'Create 1 variant' })).toBeEnabled();
  await drawer.getByRole('button', { name: 'Cancel' }).click();
});

test('adds pictures and shows them on every variant of a shade', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await openProduct(page);
  await page.getByRole('tab', { name: 'Images' }).click();
  const input = page.locator('input[type="file"]');
  const picture = (width: number, height: number) => ({
    name: `${width}.png`,
    mimeType: 'image/png',
    buffer: PNG.sync.write(new PNG({ width, height })),
  });

  await input.setInputFiles(picture(400, 1200));
  await expect(page.getByText('The image has too few or too many pixels.')).toBeVisible();
  await input.setInputFiles(picture(700, 700));
  await expect(page.getByRole('button', { name: 'Remove image 1' })).toBeVisible();
  await input.setInputFiles(picture(800, 800));
  await page.getByRole('button', { name: 'Move image 2 earlier' }).click();
  await page.getByRole('button', { name: 'Save images' }).click();
  await expect(page.getByText('Images saved')).toBeVisible();

  await page.getByRole('button', { name: 'Describe image 1' }).click();
  const describe = page.getByRole('dialog', { name: 'Describe the picture' });
  await describe.getByLabel(`Description ${ENGLISH}`).fill('Front of the kurta');
  await describe.getByRole('button', { name: 'Save' }).click();
  await expect(describe).toBeHidden();

  await page.getByRole('tab', { name: 'Variants' }).click();
  await page.getByRole('button', { name: 'Images of Ivory / Slim' }).click();
  const pick = page.getByRole('dialog', { name: 'Images of Ivory / Slim' });
  await pick.getByRole('checkbox', { name: 'Image 1' }).check();
  await choose(page, pick.getByLabel('Use them for'), 'Every variant with Ivory');
  await pick.getByRole('button', { name: 'Save' }).click();
  await expect(pick).toBeHidden();
  await page.getByRole('button', { name: 'Images of Ivory / Regular' }).click();
  const other = page.getByRole('dialog', { name: 'Images of Ivory / Regular' });
  await expect(other.getByRole('checkbox', { name: 'Image 1' })).toBeChecked();
  await expect(other.getByRole('checkbox', { name: 'Image 2' })).not.toBeChecked();
});

test('adjusts stock with a reason and keeps the history', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await openSection(page, 'Inventory');
  await page.getByRole('searchbox', { name: 'Search product, SKU or barcode' }).fill('maroon');
  await page.keyboard.press('Enter');
  const sku = 'LINEN-KURTA-MAROON-SLIM';
  const row = page.getByRole('row').filter({ hasText: sku });
  await expect(page.getByRole('row')).toHaveCount(2);

  await page.getByRole('button', { name: `Adjust the stock of ${sku}` }).click();
  const adjust = page.getByRole('dialog', { name: `Adjust the stock of ${sku}` });
  await adjust.getByLabel('Units to add or remove').fill('-6');
  await adjust.getByRole('button', { name: 'Save change' }).click();
  await expect(adjust.getByText('Only 5 in stock')).toBeVisible();
  await adjust.getByRole('radio', { name: 'Damaged or lost' }).check();
  await adjust.getByLabel('Units damaged or lost').fill('5');
  await expect(adjust.getByText('Stock after this: 0')).toBeVisible();
  await adjust.getByLabel('Reason').fill('Water damage');
  await adjust.getByRole('button', { name: 'Save change' }).click();
  await expect(adjust).toBeHidden();
  await expect(row).toContainText('Out of stock');

  await page.getByRole('button', { name: `History of ${sku}` }).click();
  const history = page.getByRole('dialog', { name: `Stock history of ${sku}` });
  await expect(history.getByRole('row', { name: /Damaged or lost/ })).toContainText('Water damage');
  await expect(history.getByRole('row', { name: /Damaged or lost/ })).toContainText('-5');
  await expect(history.getByRole('row', { name: /Opening stock/ })).toContainText('+5');
});

test('filters the list, and shows it in Urdu', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await openSection(page, 'Products');
  const row = page.getByRole('row').filter({ hasText: 'linen-kurta' });
  // Only the maroon variant is sold out.
  await expect(row).toContainText('Low stock');
  await expect(row).toContainText('Published');
  await page.getByRole('checkbox', { name: 'Urdu missing' }).check();
  await expect(row).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Urdu missing' }).uncheck();
  await expect(row).toHaveCount(1);

  await page.goto('/ur/admin/catalog/products');
  await page.getByRole('link', { name: 'لینن کرتا' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'لینن کرتا' })).toBeVisible();
  await page.getByRole('tab', { name: 'اقسام' }).click();
  await expect(page.getByRole('row', { name: /میرون \/ سلم/ })).toContainText('3,600 روپے');
});
