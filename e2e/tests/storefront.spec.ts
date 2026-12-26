import { type Browser, expect, type Page, test } from '@playwright/test';
import {
  callApi,
  expectAccessible,
  INTERNAL_API_SECRET,
  refreshStorefront,
  setThemeCookie,
  signInAsSuperAdmin,
} from './support';

/**
 * Phase 8: the storefront's category, product and search pages. The catalog is made through
 * the admin API: products.spec.ts and catalog.spec.ts cover those screens.
 */
test.describe.configure({ mode: 'serial' });

interface Created {
  id: string;
  version: number;
}
interface Product extends Created {
  variants: Created[];
}

let shirtId = '';

/** An active attribute; returns its id and its value ids by code. */
async function attribute(
  page: Page,
  body: { code: string; type: string; nameEn: string; nameUr: string; filterDisplay: string },
  values: { key: string; [field: string]: unknown }[],
) {
  const { id } = await callApi<Created>(page, 'POST', '/admin/attributes', {
    ...body,
    ...(body.type === 'NUMBER' && { unit: 'ml' }),
    isActive: true,
  });
  const ids: Record<string, string> = {};
  for (const { key, ...value } of values) {
    const created = await callApi<Created>(page, 'POST', `/admin/attributes/${id}/values`, {
      ...value,
      isActive: true,
    });
    ids[key] = created.id;
  }
  return { id, ids };
}

async function category(
  page: Page,
  names: { nameEn: string; nameUr: string; slug: string },
  axes: string[],
) {
  const { id, version } = await callApi<Created>(page, 'POST', '/admin/categories', names);
  const assigned = await callApi<Created>(page, 'PUT', `/admin/categories/${id}/attributes`, {
    version,
    attributes: axes.map((attributeId) => ({
      attributeId,
      role: 'VARIANT',
      isRequired: true,
      isFilterable: true,
    })),
  });
  await callApi(page, 'POST', `/admin/categories/${id}/publish`, { version: assigned.version });
  return id;
}

async function product(
  page: Page,
  names: { nameEn: string; nameUr: string; slug: string; primaryCategoryId: string },
  axes: string[],
  combinations: object[],
) {
  const { id } = await callApi<Created>(page, 'POST', '/admin/products', names);
  let current = await callApi<Product>(page, 'GET', `/admin/products/${id}`);
  current = await callApi<Product>(page, 'PUT', `/admin/products/${id}/axes`, {
    version: current.version,
    attributeIds: axes,
  });
  current = await callApi<Product>(page, 'POST', `/admin/products/${id}/variants/generate`, {
    combinations,
  });
  await callApi(page, 'POST', `/admin/products/${id}/publish`, { version: current.version });
  return id;
}

async function prepareCatalog(browser: Browser) {
  const page = await browser.newPage();
  await signInAsSuperAdmin(page);
  const tone = await attribute(
    page,
    {
      code: 'tone',
      type: 'COLOR_SWATCH',
      nameEn: 'Tone',
      nameUr: 'رنگ',
      filterDisplay: 'SWATCH',
    },
    [
      { key: 'navy', code: 'navy', labelEn: 'Navy', labelUr: 'نیوی', colorHex: '#1F2A44' },
      { key: 'olive', code: 'olive', labelEn: 'Olive', labelUr: 'زیتونی', colorHex: '#6B7043' },
    ],
  );
  const length = await attribute(
    page,
    {
      code: 'length',
      type: 'SELECT',
      nameEn: 'Length',
      nameUr: 'لمبائی',
      filterDisplay: 'CHECKBOX',
    },
    [
      { key: 'short', code: 'short', labelEn: 'Short', labelUr: 'چھوٹی' },
      { key: 'long', code: 'long', labelEn: 'Long', labelUr: 'لمبی' },
    ],
  );
  const bottle = await attribute(
    page,
    {
      code: 'bottle',
      type: 'NUMBER',
      nameEn: 'Bottle',
      nameUr: 'بوتل',
      filterDisplay: 'CHECKBOX',
    },
    [
      { key: '50', numericValue: 50 },
      { key: '100', numericValue: 100 },
    ],
  );
  const shirts = await category(
    page,
    { nameEn: 'Summer shirts', nameUr: 'گرمیوں کی قمیضیں', slug: 'summer-shirts' },
    [tone.id, length.id],
  );
  const scents = await category(page, { nameEn: 'Scents', nameUr: 'خوشبوئیں', slug: 'scents' }, [
    bottle.id,
  ]);
  const { navy, olive } = tone.ids;
  const { short, long } = length.ids;
  // Navy: short in stock, long sold out. Olive: only short, dearer.
  shirtId = await product(
    page,
    {
      nameEn: 'Harbour shirt',
      nameUr: 'ہاربر قمیض',
      slug: 'harbour-shirt',
      primaryCategoryId: shirts,
    },
    [tone.id, length.id],
    [
      { valueIds: [navy, short], price: 250_000, stock: 5 },
      { valueIds: [navy, long], price: 260_000, stock: 0 },
      { valueIds: [olive, short], price: 300_000, compareAtPrice: 350_000, stock: 2 },
    ],
  );
  await product(
    page,
    {
      nameEn: 'Orchard shirt',
      nameUr: 'باغ قمیض',
      slug: 'orchard-shirt',
      primaryCategoryId: shirts,
    },
    [tone.id, length.id],
    [{ valueIds: [olive, long], price: 180_000, stock: 1 }],
  );
  await product(
    page,
    {
      nameEn: 'Midnight cedar',
      nameUr: 'آدھی رات کا دیودار',
      slug: 'midnight-cedar',
      primaryCategoryId: scents,
    },
    [bottle.id],
    [
      { valueIds: [bottle.ids['50']], price: 500_000, stock: 3 },
      { valueIds: [bottle.ids['100']], price: 900_000, stock: 3 },
    ],
  );
  await refreshStorefront(page.request);
  await page.close();
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  await prepareCatalog(browser);
});

const cards = (page: Page) => page.getByRole('main').getByRole('article');

test('filters each category by its own attributes', async ({ page }) => {
  await page.goto('/en');
  await page.getByRole('navigation', { name: 'Categories' }).getByText('Scents').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Scents' })).toBeVisible();
  const filters = page.getByRole('region', { name: 'Filters' });
  const groups = filters.getByRole('group');
  await expect(groups).toHaveCount(2);
  await expect(filters.getByRole('group', { name: 'Price' })).toBeVisible();
  await expect(filters.getByRole('group', { name: 'Bottle' })).toContainText('50 ml');

  await page.goto('/en/c/summer-shirts');
  await expect(groups).toHaveCount(3);
  await expect(filters.getByRole('group', { name: 'Bottle' })).toHaveCount(0);
  await expect(cards(page)).toHaveCount(2);

  // Both filters must hold for one variant: the olive shirt is not both, the other not in stock.
  await filters.getByRole('checkbox', { name: 'Navy' }).check();
  await expect(page).toHaveURL(/\?f_tone=navy$/);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('Harbour shirt');
  await filters.getByRole('checkbox', { name: 'Long' }).check();
  await expect(page).toHaveURL(/\?f_length=long&f_tone=navy$/);
  await expect(cards(page)).toHaveCount(1);
  await filters.getByRole('checkbox', { name: 'In stock only' }).check();
  await expect(page.getByText('No products match')).toBeVisible();

  await page.getByRole('button', { name: 'Remove filter: Navy' }).click();
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('Orchard shirt');
  await page.goBack();
  await expect(filters.getByRole('checkbox', { name: 'Navy' })).toBeChecked();
  await page.getByRole('button', { name: 'Clear all' }).click();
  await expect(page).toHaveURL(/\/en\/c\/summer-shirts$/);
  await expect(cards(page)).toHaveCount(2);
});

test('sorts and filters by price', async ({ page }) => {
  await page.goto('/en/c/summer-shirts');
  await page.getByLabel('Sort by').selectOption('Price: low to high');
  await expect(page).toHaveURL(/sort=price_asc/);
  await expect(cards(page).first()).toContainText('Orchard shirt');

  await page.getByLabel('Price: from').fill('3000');
  await page.getByLabel('Price: to').fill('2000');
  await page.getByRole('button', { name: 'Apply: Price' }).click();
  await expect(page.getByText('The first value must not be higher')).toBeVisible();
  await page.getByLabel('Price: from').fill('2000');
  await page.getByLabel('Price: to').fill('');
  await page.getByRole('button', { name: 'Apply: Price' }).click();
  await expect(page).toHaveURL(/price=2000-/);
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Remove filter: Rs 2,000 or more' })).toBeVisible();
});

test('shows the price and stock of the chosen variant', async ({ page }) => {
  await page.goto('/en/p/harbour-shirt');
  const main = page.getByRole('main');
  const offer = main.getByRole('status');
  await expect(offer).toContainText('Rs 2,500');
  await expect(offer).toContainText('In stock');

  await main.getByRole('radio', { name: 'Long' }).check({ force: true });
  await expect(offer).toContainText('Rs 2,600');
  await expect(offer).toContainText('Sold out');

  // There is no long olive one: the length changes with the colour.
  await main.getByRole('radio', { name: 'Olive' }).check({ force: true });
  await expect(offer).toContainText('Rs 3,000');
  await expect(offer).toContainText('Rs 3,500');
  await expect(main.getByRole('radio', { name: 'Short' })).toBeChecked();

  // The choice survives a reload and the language switch.
  await expect(page).toHaveURL(/variant=/);
  await page.getByRole('button', { name: 'Switch to اردو' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'ہاربر قمیض' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(offer).toContainText('3,000 روپے');
});

test('tells search engines about a product in both languages', async ({ page, baseURL }) => {
  for (const [locale, name] of [
    ['en', 'Harbour shirt'],
    ['ur', 'ہاربر قمیض'],
  ] as const) {
    await page.goto(`/${locale}/p/harbour-shirt?variant=x&utm_source=mail`);
    await expect(page).toHaveTitle(new RegExp(`^${name} · `));
    const link = (selector: string) => page.locator(`link${selector}`);
    const path = 'p/harbour-shirt';
    await expect(link('[rel=canonical]')).toHaveAttribute('href', `${baseURL}/${locale}/${path}`);
    await expect(link('[hreflang=en-PK]')).toHaveAttribute('href', `${baseURL}/en/${path}`);
    await expect(link('[hreflang=ur-PK]')).toHaveAttribute('href', `${baseURL}/ur/${path}`);
    await expect(link('[hreflang=x-default]')).toHaveAttribute('href', `${baseURL}/en/${path}`);
    const [data] = await page.locator('script[type="application/ld+json"]').allTextContents();
    expect(JSON.parse(data!)).toMatchObject({
      '@type': 'Product',
      name,
      offers: { lowPrice: '2500', highPrice: '3000', priceCurrency: 'PKR' },
    });
  }

  await page.goto('/en/c/summer-shirts?f_tone=navy');
  await expect(page.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex, follow');
  const sitemap = await (await page.request.get('/sitemap.xml')).text();
  expect(sitemap).toContain(`<loc>${baseURL}/ur/p/harbour-shirt</loc>`);
  const robots = await (await page.request.get('/robots.txt')).text();
  expect(robots).toContain(`Sitemap: ${baseURL}/sitemap.xml`);
});

test('finds products while typing and on the results page', async ({ page }) => {
  await page.goto('/en');
  const search = page.getByRole('combobox', { name: 'Search products' });
  await search.fill('harbor shirt');
  const options = page.getByRole('option');
  await expect(options.first()).toContainText('Harbour shirt');
  await search.press('ArrowDown');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');
  await search.press('Enter');
  await expect(page).toHaveURL(/\/en\/p\/harbour-shirt$/);
  await expect(options).toHaveCount(0);

  await search.fill('shirt');
  await search.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Results for “shirt”' })).toBeVisible();
  await expect(cards(page)).toHaveCount(2);

  await page.goto(`/ur/search?q=${encodeURIComponent('دیودار')}`);
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page)).toContainText('آدھی رات کا دیودار');
});

test('answers 404 for what is not published', async ({ page }) => {
  for (const path of ['/en/p/no-such-product', '/ur/c/no-such-category', '/en/p/Bad%20Slug']) {
    expect((await page.goto(path))!.status(), path).toBe(404);
    await expect(page.getByRole('banner')).toBeVisible();
  }
});

test('shows a new price once the cache is refreshed', async ({ page, request }) => {
  await page.goto('/en/p/harbour-shirt');
  await expect(page.getByRole('main').getByRole('status')).toContainText('Rs 2,500');

  await signInAsSuperAdmin(page);
  const { variants } = await callApi<Product>(page, 'GET', `/admin/products/${shirtId}`);
  await callApi(page, 'PATCH', `/admin/products/${shirtId}/variants/${variants[0]!.id}`, {
    version: variants[0]!.version,
    price: 240_000,
  });

  const refresh = (key: string, tags: string[]) =>
    request.post('/api/revalidate', { headers: { 'x-internal-key': key }, data: { tags } });
  expect((await refresh('wrong', ['products'])).status()).toBe(403);
  expect((await refresh(INTERNAL_API_SECRET, ['anything'])).status()).toBe(400);
  await refreshStorefront(request);
  await page.goto('/en/p/harbour-shirt');
  await expect(page.getByRole('main').getByRole('status')).toContainText('Rs 2,400');
});

test.describe('accessibility', () => {
  const PAGES = [
    '',
    '/c/summer-shirts?f_tone=navy',
    '/p/harbour-shirt',
    '/search?q=shirt',
  ] as const;
  for (const locale of ['en', 'ur'] as const) {
    for (const mode of ['light', 'dark'] as const) {
      test(`${locale} · ${mode}`, async ({ page, context, baseURL }) => {
        await setThemeCookie(context, baseURL!, mode);
        for (const path of PAGES) {
          await page.goto(`/${locale}${path}`);
          await expectAccessible(page);
        }
        // The open suggestions, and a phone's filters.
        await page.goto(`/${locale}/c/summer-shirts`);
        await page.getByRole('combobox', { name: /./ }).first().fill('shirt');
        await expect(page.getByRole('option').first()).toBeVisible();
        await expectAccessible(page);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`/${locale}/c/summer-shirts`);
        await page.locator('[aria-controls][aria-expanded=false]:not([role])').click();
        await expect(page.getByRole('checkbox').first()).toBeVisible();
        await expectAccessible(page);
      });
    }
  }
});
