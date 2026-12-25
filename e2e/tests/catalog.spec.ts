import { expect, type Locator, type Page, test } from '@playwright/test';
import { signInAsSuperAdmin } from './support';

/**
 * Phase 5 "done when": the clothing and perfume attribute sets can be modelled from the
 * UI. Attributes and values first, then the category trees that use them, then publishing
 * with its Urdu rule.
 */
test.describe.configure({ mode: 'serial' });

interface NewAttribute {
  en: string;
  ur: string;
  type: 'List' | 'Colour' | 'Free text' | 'Number';
  unit?: string;
  /** Labels in both languages, a colour, or just a number. */
  values: ({ en: string; ur: string; color?: string } | number)[];
}

const SIZE: NewAttribute = {
  en: 'Size',
  ur: 'سائز',
  type: 'List',
  values: [
    { en: 'Small', ur: 'چھوٹا' },
    { en: 'Large', ur: 'بڑا' },
  ],
};
const CLOTHING: NewAttribute[] = [
  SIZE,
  {
    en: 'Colour',
    ur: 'رنگ',
    type: 'Colour',
    values: [{ en: 'Navy blue', ur: 'گہرا نیلا', color: '#1F2A44' }],
  },
  { en: 'Fabric', ur: 'کپڑا', type: 'List', values: [{ en: 'Cotton', ur: 'سوتی' }] },
];
const PERFUME: NewAttribute[] = [
  { en: 'Volume', ur: 'حجم', type: 'Number', unit: 'ml', values: [50, 100] },
  { en: 'Bottle type', ur: 'بوتل کی قسم', type: 'List', values: [{ en: 'Spray', ur: 'اسپرے' }] },
  {
    en: 'Fragrance notes',
    ur: 'خوشبو کے نوٹس',
    type: 'List',
    values: [
      { en: 'Oud', ur: 'عود' },
      { en: 'Rose', ur: 'گلاب' },
    ],
  },
];

const ENGLISH = '(English)';
const URDU = '(اردو)';

async function openSection(page: Page, name: string) {
  await page
    .getByRole('navigation', { name: 'Admin sections' })
    .getByRole('link', { name })
    .click();
  await expect(page.getByRole('heading', { level: 2, name })).toBeVisible();
}

async function choose(page: Page, select: Locator, option: string) {
  await select.click();
  await page
    .locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    .getByText(option, { exact: true })
    .click();
}

async function closeDrawer(page: Page, drawer: Locator) {
  await drawer.getByRole('button', { name: 'Close' }).first().click();
  await expect(drawer).toBeHidden();
}

async function createAttribute(page: Page, attribute: NewAttribute) {
  await page.getByRole('button', { name: 'New attribute' }).click();
  const form = page.getByRole('dialog', { name: 'New attribute' });
  await form.getByLabel(`Name ${ENGLISH}`).fill(attribute.en);
  await form.getByLabel(`Name ${URDU}`).fill(attribute.ur);
  // The code is suggested from the English name.
  await expect(form.getByLabel('Code')).toHaveValue(attribute.en.toLowerCase().replace(' ', '_'));
  if (attribute.type !== 'List') await choose(page, form.getByLabel('Type'), attribute.type);
  if (attribute.unit) await form.getByLabel('Unit').fill(attribute.unit);
  await form.getByLabel('Active').click();
  await form.getByRole('button', { name: 'Create attribute' }).click();
  await expect(form).toBeHidden();

  const row = page.getByRole('row', { name: new RegExp(`^${attribute.en}`) });
  await row.getByRole('button', { name: 'Values' }).click();
  const values = page.getByRole('dialog', { name: `Values of ${attribute.en}` });
  for (const value of attribute.values) {
    let shown: string;
    if (typeof value === 'number') {
      await values.getByLabel(`Number (${attribute.unit})`).fill(String(value));
      shown = `${value} ${attribute.unit}`;
    } else {
      await values.getByLabel(`Label ${ENGLISH}`).fill(value.en);
      await values.getByLabel(`Label ${URDU}`).fill(value.ur);
      await expect(values.getByLabel('Code')).toHaveValue(value.en.toLowerCase().replace(' ', '-'));
      if (value.color) {
        await values.getByRole('textbox', { name: /Colour$/ }).fill(value.color);
      }
      shown = value.en;
    }
    await values.getByRole('button', { name: 'Add value' }).click();
    await expect(values.getByRole('row', { name: new RegExp(`^${shown}`) })).toContainText(
      'Active',
    );
  }
  await closeDrawer(page, values);
  await expect(row).toContainText(String(attribute.values.length));
}

const categoryRow = (page: Page, slug: string) =>
  page.getByRole('row').filter({ has: page.getByText(slug, { exact: true }) });

async function createCategory(
  page: Page,
  category: { en: string; ur?: string; slug: string },
  parentSlug?: string,
) {
  if (parentSlug) {
    await categoryRow(page, parentSlug)
      .getByRole('button', { name: /^More actions/ })
      .click();
    await page.getByRole('menuitem', { name: 'Add subcategory' }).click();
  } else {
    await page.getByRole('button', { name: 'New category' }).click();
  }
  const form = page.getByRole('dialog', { name: /^New category/ });
  await form.getByLabel(`Name ${ENGLISH}`).fill(category.en);
  if (category.ur) await form.getByLabel(`Name ${URDU}`).fill(category.ur);
  await form.getByLabel('Web address name').fill(category.slug);
  await form.getByRole('button', { name: 'Create category' }).click();
  await expect(form).toBeHidden();
  await expect(categoryRow(page, category.slug)).toContainText('Draft');
}

/** Assigns attributes to a category; `variant` ones get that role and become required. */
async function assignAttributes(
  page: Page,
  slug: string,
  attributes: { name: string; variant?: boolean }[],
) {
  await categoryRow(page, slug).getByRole('button', { name: 'Attributes' }).click();
  const drawer = page.getByRole('dialog', { name: /^Attributes of/ });
  for (const { name, variant } of attributes) {
    await choose(page, drawer.getByRole('combobox', { name: 'Add an attribute' }), name);
    await expect(drawer.getByRole('checkbox', { name: `Filter by ${name}` })).toBeChecked();
    if (variant) {
      await choose(page, drawer.getByRole('combobox', { name: `Role of ${name}` }), 'Variant');
      await drawer.getByRole('checkbox', { name: `${name} is required` }).check();
    }
  }
  await drawer.getByRole('button', { name: 'Save' }).click();
  await expect(drawer).toBeHidden();
}

test('models the clothing and perfume attributes', async ({ page }) => {
  test.setTimeout(180_000);
  await signInAsSuperAdmin(page);
  await openSection(page, 'Attributes');
  for (const attribute of [...CLOTHING, ...PERFUME]) await createAttribute(page, attribute);

  // An active attribute needs its Urdu name.
  await page
    .getByRole('row', { name: /^Fabric/ })
    .getByRole('button', { name: 'Edit' })
    .click();
  const edit = page.getByRole('dialog', { name: 'Edit attribute' });
  await edit.getByLabel(`Name ${URDU}`).fill('');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit.getByText('Urdu is needed to publish')).toBeVisible();
  await edit.getByRole('button', { name: 'Cancel' }).click();
});

test('models both category trees, with inherited attributes, and publishes', async ({ page }) => {
  test.setTimeout(180_000);
  await signInAsSuperAdmin(page);
  await openSection(page, 'Categories');

  await createCategory(page, { en: 'Clothing', ur: 'ملبوسات', slug: 'clothing' });
  await createCategory(page, { en: 'Men', ur: 'مرد', slug: 'men' }, 'clothing');
  await createCategory(page, { en: 'Shirts', slug: 'mens-shirts' }, 'men');
  await createCategory(page, { en: 'Fragrance', ur: 'خوشبو', slug: 'fragrance' });
  await createCategory(
    page,
    { en: 'Eau de Parfum', ur: 'او ڈی پرفیوم', slug: 'eau-de-parfum' },
    'fragrance',
  );

  await assignAttributes(page, 'clothing', [
    { name: 'Size', variant: true },
    { name: 'Colour', variant: true },
  ]);
  await assignAttributes(page, 'mens-shirts', [{ name: 'Fabric' }]);
  await assignAttributes(page, 'eau-de-parfum', [
    { name: 'Volume', variant: true },
    { name: 'Bottle type', variant: true },
    { name: 'Fragrance notes' },
  ]);

  // Shirts have Size and Colour from Clothing plus their own Fabric.
  await categoryRow(page, 'mens-shirts').getByRole('button', { name: 'Attributes' }).click();
  const shirts = page.getByRole('dialog', { name: 'Attributes of Shirts' });
  for (const name of ['Size', 'Colour']) {
    await expect(shirts.getByRole('row', { name: new RegExp(`^${name} Clothing`) })).toContainText(
      'Variant',
    );
  }
  await expect(shirts.getByRole('checkbox', { name: 'Filter by Fabric' })).toBeChecked();
  // Changing an inherited attribute here keeps its role.
  await shirts
    .getByRole('row', { name: /^Size/ })
    .getByRole('button', { name: 'Change here' })
    .click();
  await expect(shirts.getByRole('combobox', { name: 'Role of Size' })).toBeDisabled();
  await closeDrawer(page, shirts);

  // Publishing needs Urdu (CLAUDE.md rule 23).
  const row = categoryRow(page, 'mens-shirts');
  await expect(row).toContainText('Urdu missing');
  await row.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByText('Fill in the Urdu fields before publishing.')).toBeVisible();
  await row.getByRole('button', { name: 'Edit' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit category' });
  await edit.getByLabel(`Name ${URDU}`).fill('قمیضیں');
  await edit.getByRole('button', { name: 'Save' }).click();
  await expect(edit).toBeHidden();
  await row.getByRole('button', { name: 'Publish' }).click();
  await expect(row).toContainText('Hidden by a category above');
  for (const slug of ['men', 'clothing']) {
    await categoryRow(page, slug).getByRole('button', { name: 'Publish' }).click();
    await expect(categoryRow(page, slug)).toContainText('Published');
  }
  await expect(row).toContainText('Published');
  await expect(row).not.toContainText('Hidden by a category above');
});

test('orders, moves and deletes categories', async ({ page }) => {
  await signInAsSuperAdmin(page);
  await openSection(page, 'Categories');
  const more = async (slug: string, action: string) => {
    await categoryRow(page, slug)
      .getByRole('button', { name: /^More actions/ })
      .click();
    await page.getByRole('menuitem', { name: action, exact: true }).click();
  };
  const slugs = () => page.locator('tbody bdi').allTextContents();
  const initial = ['clothing', 'men', 'mens-shirts', 'fragrance', 'eau-de-parfum'];
  await expect.poll(slugs).toEqual(initial);

  await more('fragrance', 'Move up');
  await expect.poll(slugs).toEqual([...initial.slice(3), ...initial.slice(0, 3)]);

  await createCategory(page, { en: 'Gift sets', slug: 'gift-sets' });
  await more('gift-sets', 'Move to…');
  const move = page.getByRole('dialog', { name: 'Move Gift sets' });
  await choose(page, move.getByLabel('New place'), 'Fragrance');
  await move.getByRole('button', { name: 'Move' }).click();
  await expect(move).toBeHidden();
  await expect
    .poll(slugs)
    .toEqual(['fragrance', 'eau-de-parfum', 'gift-sets', 'clothing', 'men', 'mens-shirts']);

  // A category with subcategories stays.
  await more('fragrance', 'Delete');
  const confirm = page.getByRole('dialog', { name: /^Delete the category/ });
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('This category has subcategories.')).toBeVisible();
  await expect(confirm).toBeHidden();
  await more('gift-sets', 'Delete');
  await confirm.getByRole('button', { name: 'Delete' }).click();
  await expect(categoryRow(page, 'gift-sets')).toHaveCount(0);

  // The same screen in Urdu shows the Urdu names, right to left.
  await page.goto('/ur/admin/catalog/categories');
  await expect(page.getByRole('heading', { level: 2, name: 'زمرے' })).toBeVisible();
  await expect(categoryRow(page, 'clothing')).toContainText('ملبوسات');
});
