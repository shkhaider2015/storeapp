import { getQueueToken } from '@nestjs/bullmq';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  AttributeRole,
  AttributeType,
  FilterDisplay,
  ImageStatus,
  ProductSort,
  SystemRole,
  WebCacheTag,
} from '@storeapp/shared';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { QueueName } from '../src/core/queues/queue-names';
import { REDIS } from '../src/core/redis/redis.module';
import { type ProductDto } from '../src/modules/catalog/dto/product.dto';
import {
  type FacetDto,
  type StoreProductDto,
  type StoreProductListDto,
} from '../src/modules/storefront/dto/store-product.dto';
import { type RevalidateJobData } from '../src/modules/web-cache/web-cache.service';
import { createImage, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { API, createStaff, signIn, type StaffSession } from './support/staff';

const { VARIANT, SPECIFICATION } = AttributeRole;

interface Attribute {
  id: string;
  code: string;
  values: Record<string, string>;
}

describe('Storefront catalog (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;
  /** Part of every name here, so searches never meet other suites' products. */
  const brand = `zq${Date.now().toString(36)}`;

  let colour: Attribute;
  let size: Attribute;
  let fabric: Attribute;
  let volume: Attribute;
  let strength: Attribute;
  let clothing: { id: string; slug: string };
  let kurtas: { id: string; slug: string };
  let perfume: { id: string; slug: string };
  let linen: ProductDto;
  let cotton: ProductDto;
  let oud: ProductDto;

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);

    colour = await attribute(AttributeType.COLOR_SWATCH, FilterDisplay.SWATCH, ['navy', 'red']);
    size = await attribute(AttributeType.SELECT, FilterDisplay.CHECKBOX, ['s', 'm']);
    fabric = await attribute(AttributeType.SELECT, FilterDisplay.CHECKBOX, ['linen', 'cotton']);
    volume = await attribute(AttributeType.NUMBER, FilterDisplay.CHECKBOX, [50, 100]);
    strength = await attribute(AttributeType.NUMBER, FilterDisplay.RANGE);

    clothing = await category('Clothing', 'ملبوسات', null, [
      [colour, VARIANT, true],
      [size, VARIANT, true],
    ]);
    kurtas = await category('Kurtas', 'کرتے', clothing.id, [[fabric, SPECIFICATION, true]]);
    perfume = await category('Perfume', 'پرفیوم', null, [
      [volume, VARIANT, true],
      [strength, SPECIFICATION, true],
    ]);

    // Navy S (3 left), navy M (sold out) at Rs 2,000; red S at Rs 3,000. No red M.
    linen = await product({
      category: kurtas.id,
      name: ['Linen kurta', 'لینن کرتا'],
      axes: [colour, size],
      specs: [{ attributeId: fabric.id, valueIds: [fabric.values.linen] }],
      variants: [
        { valueIds: [colour.values.navy!, size.values.s!], price: 200_000, stock: 3 },
        { valueIds: [colour.values.navy!, size.values.m!], price: 200_000, stock: 0 },
        {
          valueIds: [colour.values.red!, size.values.s!],
          price: 300_000,
          compareAtPrice: 350_000,
          stock: 5,
        },
      ],
    });
    // Red M at Rs 1,500, sold out.
    cotton = await product({
      category: kurtas.id,
      name: ['Cotton kurta', 'کاٹن کرتا'],
      axes: [colour, size],
      specs: [{ attributeId: fabric.id, valueIds: [fabric.values.cotton] }],
      variants: [{ valueIds: [colour.values.red!, size.values.m!], price: 150_000, stock: 0 }],
    });
    oud = await product({
      category: perfume.id,
      name: ['Royal oud', 'شاہی عود'],
      axes: [volume],
      specs: [{ attributeId: strength.id, numberValue: 18 }],
      variants: [
        { valueIds: [volume.values['50']!], price: 500_000, stock: 2 },
        { valueIds: [volume.values['100']!], price: 800_000, stock: 2 },
      ],
    });
  });
  afterAll(() => app.close());

  // --- fixtures -------------------------------------------------------------------------

  async function attribute(
    type: AttributeType,
    filterDisplay: FilterDisplay,
    values: (string | number)[] = [],
  ): Promise<Attribute> {
    const code = unique('f_');
    const res = await admin
      .post('/admin/attributes', {
        code,
        type,
        filterDisplay,
        nameEn: code,
        nameUr: 'خصوصیت',
        isActive: true,
      })
      .expect(201);
    const { id } = res.body.data as { id: string };
    const ids: Record<string, string> = {};
    for (const v of values) {
      const value = await admin
        .post(
          `/admin/attributes/${id}/values`,
          typeof v === 'number'
            ? { numericValue: v, isActive: true }
            : {
                code: v,
                labelEn: `${v} ${brand}`,
                labelUr: `${v} اردو`,
                isActive: true,
                ...(type === AttributeType.COLOR_SWATCH && { colorHex: '#1F2A44' }),
              },
        )
        .expect(201);
      ids[v] = value.body.data.id as string;
    }
    return { id, code, values: ids };
  }

  async function category(
    nameEn: string,
    nameUr: string,
    parentId: string | null,
    assignments: [Attribute, AttributeRole, boolean][],
  ): Promise<{ id: string; slug: string }> {
    const slug = unique('sf-');
    const created = await admin
      .post('/admin/categories', { parentId, slug, nameEn: `${nameEn} ${brand}`, nameUr })
      .expect(201);
    const { id, version } = created.body.data as { id: string; version: number };
    const assigned = await admin
      .put(`/admin/categories/${id}/attributes`, {
        version,
        attributes: assignments.map(([a, role, isFilterable]) => ({
          attributeId: a.id,
          role,
          isRequired: false,
          isFilterable,
        })),
      })
      .expect(200);
    await admin
      .post(`/admin/categories/${id}/publish`, { version: assigned.body.data.version })
      .expect(200);
    return { id, slug };
  }

  async function product(input: {
    category: string;
    name: [string, string];
    axes: Attribute[];
    specs: object[];
    variants: object[];
  }): Promise<ProductDto> {
    const [nameEn, nameUr] = input.name;
    const created = await admin
      .post('/admin/products', {
        slug: unique('sf-p-'),
        primaryCategoryId: input.category,
        nameEn: `${nameEn} ${brand}`,
        nameUr,
      })
      .expect(201);
    const { id } = created.body.data as ProductDto;
    await admin
      .put(`/admin/products/${id}/axes`, {
        version: (await load(id)).version,
        attributeIds: input.axes.map((a) => a.id),
      })
      .expect(200);
    await admin
      .put(`/admin/products/${id}/specifications`, {
        version: (await load(id)).version,
        specifications: input.specs,
      })
      .expect(200);
    await admin
      .post(`/admin/products/${id}/variants/generate`, { combinations: input.variants })
      .expect(201);
    return act(id, 'publish');
  }

  const load = async (id: string): Promise<ProductDto> =>
    (await admin.get(`/admin/products/${id}`).expect(200)).body.data;
  const act = async (id: string, action: string): Promise<ProductDto> => {
    const { version } = await load(id);
    return (await admin.post(`/admin/products/${id}/${action}`, { version }).expect(200)).body.data;
  };
  async function editCategory(id: string, changes: object) {
    const { body } = await admin.get(`/admin/categories/${id}`).expect(200);
    await admin
      .patch(`/admin/categories/${id}`, { version: body.data.version, ...changes })
      .expect(200);
  }

  const get = (path: string, query: object = {}) =>
    request(app.getHttpServer()).get(`${API}/store${path}`).query(query);
  const list = async (query: object): Promise<StoreProductListDto> =>
    (await get('/products', query).expect(200)).body.data;
  const found = async (query: object) => (await list(query)).items.map((p) => p.id);
  const filter = (...pairs: [Attribute, string][]) =>
    Object.fromEntries(pairs.map(([a, text]) => [`filters[${a.code}]`, text]));
  const counts = (facet: FacetDto | undefined) =>
    Object.fromEntries((facet?.values ?? []).map((v) => [v.code, v.count]));
  const facetOf = (result: StoreProductListDto, a: Attribute) =>
    result.facets.attributes.find((f) => f.code === a.code);

  // --- tests ----------------------------------------------------------------------------

  describe('categories', () => {
    it('lists the visible tree and one category with its neighbours', async () => {
      const { body } = await get('/categories').expect(200);
      const ids = (body.data as { id: string }[]).map((c) => c.id);
      expect(ids.indexOf(clothing.id)).toBeLessThan(ids.indexOf(kurtas.id));

      const one = await get(`/categories/${kurtas.slug}`).expect(200);
      expect(one.body.data).toMatchObject({
        id: kurtas.id,
        ancestors: [{ id: clothing.id, slug: clothing.slug }],
        children: [],
      });
      const parent = await get(`/categories/${clothing.slug}`).expect(200);
      expect(parent.body.data.children).toMatchObject([{ id: kurtas.id }]);
      await get('/categories/no-such-category').expect(404);
    });

    it('hides a deactivated category with everything in and below it, at once', async () => {
      await get(`/products/${linen.slug}`).expect(200);
      await editCategory(clothing.id, { isActive: false });
      await get(`/categories/${kurtas.slug}`).expect(404);
      await get('/products', { category: kurtas.slug }).expect(404);
      await get(`/products/${linen.slug}`).expect(404);
      expect(await found({ q: `linen ${brand}` })).toEqual([]);
      await editCategory(clothing.id, { isActive: true });
      await get(`/products/${linen.slug}`).expect(200);
    });
  });

  describe('listing', () => {
    it('includes subcategories and offers only the attributes of the category', async () => {
      const clothes = await list({ category: clothing.slug });
      expect(clothes.items.map((p) => p.id)).toEqual([cotton.id, linen.id]);
      expect(clothes).toMatchObject({ total: 2, page: 1 });
      expect(clothes.facets.attributes.map((f) => f.code)).toEqual([colour.code, size.code]);

      const kurta = await list({ category: kurtas.slug });
      expect(kurta.facets.attributes.map((f) => f.code)).toEqual([
        colour.code,
        size.code,
        fabric.code,
      ]);
      const scents = await list({ category: perfume.slug });
      expect(scents.facets.attributes).toMatchObject([
        { code: volume.code, display: FilterDisplay.CHECKBOX, range: null },
        { code: strength.code, display: FilterDisplay.RANGE, range: { min: 18, max: 18 } },
      ]);
      expect(scents.facets.price).toEqual({ min: 500_000, max: 800_000 });
    });

    it('shows cards without stock numbers', async () => {
      const [card] = (await list({ category: perfume.slug })).items;
      expect(card).toEqual({
        id: oud.id,
        slug: oud.slug,
        nameEn: `Royal oud ${brand}`,
        nameUr: 'شاہی عود',
        image: null,
        minPrice: 500_000,
        maxPrice: 800_000,
        compareAtPrice: null,
        inStock: true,
      });
    });

    it('needs one variant to meet all filters', async () => {
      const search = (...pairs: [Attribute, string][]) =>
        found({ category: clothing.slug, ...filter(...pairs) });
      expect(await search([colour, 'navy'])).toEqual([linen.id]);
      expect(await search([colour, 'navy,red'])).toEqual([cotton.id, linen.id]);
      // The linen kurta comes in red and in M, but not in red M.
      expect(await search([colour, 'red'], [size, 'm'])).toEqual([cotton.id]);
      // Only the red one costs Rs 3,000.
      expect(
        await found({
          category: clothing.slug,
          ...filter([colour, 'navy']),
          priceMin: 250_000,
        }),
      ).toEqual([]);
      // Navy M exists but is sold out.
      expect(
        await found({ category: clothing.slug, ...filter([size, 'm']), inStock: true }),
      ).toEqual([]);
    });

    it('counts what each choice would give, ignoring the filter on the attribute itself', async () => {
      const all = await list({ category: kurtas.slug });
      expect(counts(facetOf(all, colour))).toEqual({ navy: 1, red: 2 });
      expect(all.facets.inStock).toBe(1);

      const red = await list({ category: kurtas.slug, ...filter([colour, 'red']) });
      // Navy could still be added; sizes and fabrics count red variants only.
      expect(counts(facetOf(red, colour))).toEqual({ navy: 1, red: 2 });
      expect(counts(facetOf(red, size))).toEqual({ s: 1, m: 1 });
      expect(counts(facetOf(red, fabric))).toEqual({ linen: 1, cotton: 1 });
      expect(red.facets.price).toEqual({ min: 150_000, max: 300_000 });

      const redM = await list({
        category: kurtas.slug,
        ...filter([colour, 'red'], [size, 'm'], [fabric, 'linen']),
      });
      expect(redM).toMatchObject({ total: 0, items: [] });
      // Chosen values stay visible at 0, or they could not be taken back.
      expect(facetOf(redM, size)!.values).toEqual([
        expect.objectContaining({ code: 's', count: 1, selected: false }),
        expect.objectContaining({ code: 'm', count: 0, selected: true }),
      ]);
    });

    it('filters numbers by value and by range', async () => {
      const search = (...pairs: [Attribute, string][]) =>
        found({ category: perfume.slug, ...filter(...pairs) });
      expect(counts(facetOf(await list({ category: perfume.slug }), volume))).toEqual({
        50: 1,
        100: 1,
      });
      expect(await search([volume, '100'])).toEqual([oud.id]);
      expect(await search([volume, '75'])).toEqual([]);
      expect(await search([strength, '15-20'])).toEqual([oud.id]);
      expect(await search([strength, '20-'])).toEqual([]);
    });

    it('sorts and pages', async () => {
      const ids = (sort: string) => found({ category: clothing.slug, sort });
      expect(await ids(ProductSort.PRICE_ASC)).toEqual([cotton.id, linen.id]);
      expect(await ids(ProductSort.PRICE_DESC)).toEqual([linen.id, cotton.id]);
      const second = await list({ category: clothing.slug, page: 2, pageSize: 1 });
      expect(second).toMatchObject({ total: 2, page: 2, pageSize: 1 });
      expect(second.items.map((p) => p.id)).toEqual([linen.id]);
    });

    it('ignores unknown filters and refuses malformed ones', async () => {
      expect(
        await found({
          category: perfume.slug,
          'filters[no_such]': 'x',
          ...filter([colour, 'navy']),
        }),
      ).toEqual([oud.id]);
      for (const query of [
        { 'filters[a][b]': 'c' },
        { filters: 'navy' },
        { 'filters[Bad-Code]': 'x' },
        { priceMin: -1 },
        { sort: 'best' },
        { sort: ProductSort.RELEVANCE },
        { pageSize: 500 },
        { unknown: 1 },
      ]) {
        const res = await get('/products', query);
        expect([query, res.status]).toEqual([query, 400]);
      }
    });
  });

  describe('search', () => {
    it.each([
      ['stems and word order', () => `kurtas linen ${brand}`],
      ['an unfinished last word', () => `${brand} lin`],
      ['a misspelled word', () => `linan kurtha ${brand}`],
      ['punctuation', () => `"linen" & (kurta) ${brand}!`],
      ['a colour', () => `navy ${brand}`],
      ['its SKU', () => linen.variants[0]!.sku],
    ])('finds a product by %s', async (_name, text) => {
      expect((await found({ q: text() }))[0]).toBe(linen.id);
    });

    it('finds Urdu text however it was typed', async () => {
      const urdu = 'لینن کرتا';
      // Arabic yeh and kaf with a vowel mark, as typed on an Arabic keyboard.
      const arabic = 'لينن كُرتا';
      for (const q of [urdu, arabic]) {
        expect(await found({ q, category: kurtas.slug })).toEqual([linen.id]);
      }
    });

    it('allows misspellings in every word, but not other words', async () => {
      expect(await found({ q: `the linan kurtha for ${brand}` })).toEqual([linen.id]);
      expect(await found({ q: `lipstick kurtha ${brand}` })).toEqual([]);
    });

    it('finds nothing for unrelated or empty words', async () => {
      expect(await found({ q: 'xylophone' })).toEqual([]);
      expect(await found({ q: '!!' })).toEqual([]);
      expect((await get('/products', { q: '  ' })).status).toBe(400);
    });

    it('combines with filters, and offers those of every category', async () => {
      const result = await list({ q: brand, ...filter([colour, 'navy']) });
      expect(result.items.map((p) => p.id)).toEqual([linen.id]);
      expect(facetOf(await list({ q: brand }), volume)).toBeDefined();
    });

    it('follows renamed products, categories and values', async () => {
      const word = unique('renamed');
      const { version } = await load(oud.id);
      await admin
        .patch(`/admin/products/${oud.id}`, { version, nameEn: `Oud ${word} ${brand}` })
        .expect(200);
      expect(await found({ q: word })).toEqual([oud.id]);

      const scent = unique('scents');
      await editCategory(perfume.id, { nameEn: `Perfume ${scent} ${brand}` });
      expect(await found({ q: scent })).toEqual([oud.id]);

      const shade = unique('shade');
      const values = await admin.get(`/admin/attributes/${colour.id}/values`).expect(200);
      const navy = (values.body.data as { id: string; version: number }[]).find(
        (v) => v.id === colour.values.navy,
      )!;
      await admin
        .patch(`/admin/attributes/${colour.id}/values/${navy.id}`, {
          version: navy.version,
          labelEn: `Navy ${shade} ${brand}`,
        })
        .expect(200);
      expect(await found({ q: shade })).toEqual([linen.id]);
    });

    it('suggests categories and products', async () => {
      const { body } = await get('/search/suggest', { q: `kurta` }).expect(200);
      expect((body.data.categories as { id: string }[]).map((c) => c.id)).toContain(kurtas.id);
      expect((body.data.products as { id: string }[]).map((p) => p.id)).toEqual(
        expect.arrayContaining([linen.id, cotton.id]),
      );
      const short = await get('/search/suggest', { q: 'k' }).expect(200);
      expect(short.body.data).toEqual({ categories: [], products: [] });
      await get('/search/suggest').expect(400);
    });
  });

  describe('product page', () => {
    it('has everything a customer needs and nothing internal', async () => {
      const { body } = await get(`/products/${linen.slug}`).expect(200);
      const data = body.data as StoreProductDto;
      expect(data).toMatchObject({
        id: linen.id,
        minPrice: 200_000,
        maxPrice: 300_000,
        inStock: true,
        isReturnable: true,
        breadcrumbs: [{ slug: clothing.slug }, { slug: kurtas.slug }],
      });
      expect(data.axes.map((a) => [a.code, a.values.map((v) => v.code)])).toEqual([
        [colour.code, ['navy', 'red']],
        [size.code, ['s', 'm']],
      ]);
      expect(data.variants.map((v) => [v.valueIds, v.price, v.compareAtPrice, v.inStock])).toEqual([
        [[colour.values.navy, size.values.s], 200_000, null, true],
        [[colour.values.navy, size.values.m], 200_000, null, false],
        [[colour.values.red, size.values.s], 300_000, 350_000, true],
      ]);
      expect(data.specifications).toMatchObject([
        { code: fabric.code, values: [{ en: `linen ${brand}`, ur: 'linen اردو' }] },
      ]);
      const text = JSON.stringify(body);
      for (const key of ['"stock"', 'lowStock', 'barcode', 'version', 'status', 'createdBy']) {
        expect(text).not.toContain(key);
      }
    });

    it('is not found while a draft, archived or unknown', async () => {
      const draft = await admin
        .post('/admin/products', {
          slug: unique('sf-draft-'),
          primaryCategoryId: kurtas.id,
          nameEn: `Draft ${brand}`,
        })
        .expect(201);
      await get(`/products/${draft.body.data.slug}`).expect(404);
      await get('/products/no-such-product').expect(404);
      await get('/products/Not%20a%20slug').expect(404);
    });

    it('shows pictures only once they are processed', async () => {
      const ready = await createImage(db);
      const pending = await createImage(db, { status: ImageStatus.PENDING });
      const { version } = await load(cotton.id);
      await admin
        .put(`/admin/products/${cotton.id}/images`, { version, imageIds: [pending, ready] })
        .expect(200);
      const { body } = await get(`/products/${cotton.slug}`).expect(200);
      expect((body.data as StoreProductDto).images.map((i) => i.id)).toEqual([ready]);
      const [card] = (await list({ q: `cotton ${brand}` })).items;
      expect(card!.image!.id).toBe(ready);
    });

    it('is listed in the sitemap', async () => {
      const { body } = await get('/sitemap').expect(200);
      const slugs = (entries: { slug: string }[]) => entries.map((e) => e.slug);
      expect(slugs(body.data.categories)).toContain(kurtas.slug);
      expect(slugs(body.data.products)).toContain(linen.slug);
    });
  });

  describe('freshness', () => {
    const queue = () => app.get<Queue<RevalidateJobData>>(getQueueToken(QueueName.REVALIDATE));
    /** The tags sent to the web while `change` ran. */
    async function tagsSentBy(change: () => Promise<unknown>): Promise<string[]> {
      await queue().obliterate({ force: true });
      await change();
      const jobs = await queue().getJobs();
      return [...new Set(jobs.flatMap((job) => job.data.tags))].sort();
    }

    it('shows new prices at once and tells the web to refresh', async () => {
      const [variant] = (await load(oud.id)).variants;
      await get(`/products/${oud.slug}`).expect(200);
      const tags = await tagsSentBy(() =>
        admin
          .patch(`/admin/products/${oud.id}/variants/${variant!.id}`, {
            version: variant!.version,
            price: 450_000,
          })
          .expect(200),
      );
      expect(tags).toEqual([WebCacheTag.PRODUCTS]);
      const { body } = await get(`/products/${oud.slug}`).expect(200);
      expect(body.data.minPrice).toBe(450_000);
      expect((await list({ category: perfume.slug })).items[0]!.minPrice).toBe(450_000);
    });

    it('follows a variant that sells out, but not every sale', async () => {
      const [variant] = (await load(linen.id)).variants;
      const adjust = (delta: number) =>
        admin
          .post('/admin/inventory/adjustments', {
            variantId: variant!.id,
            type: 'MANUAL_ADJUSTMENT',
            reason: 'Counted',
            delta,
          })
          .set('Idempotency-Key', unique('storefront-adjust-key-'))
          .expect(201);
      expect(await tagsSentBy(() => adjust(-1))).toEqual([]);
      expect(await tagsSentBy(() => adjust(-2))).toEqual([WebCacheTag.PRODUCTS]);
      const { body } = await get(`/products/${linen.slug}`).expect(200);
      expect((body.data as StoreProductDto).variants[0]!.inStock).toBe(false);
    });

    it('sends the structure tag for categories and attributes, and nothing for drafts', async () => {
      expect(await tagsSentBy(() => editCategory(kurtas.id, { isReturnable: false }))).toEqual([
        WebCacheTag.CATEGORIES,
      ]);
      const { body } = await get(`/products/${linen.slug}`).expect(200);
      expect(body.data.isReturnable).toBe(false);

      const draft = await admin
        .post('/admin/products', {
          slug: unique('sf-draft-'),
          primaryCategoryId: kurtas.id,
          nameEn: 'Draft',
        })
        .expect(201);
      const { id, version } = draft.body.data as ProductDto;
      expect(
        await tagsSentBy(() =>
          admin.patch(`/admin/products/${id}`, { version, nameEn: 'Other' }).expect(200),
        ),
      ).toEqual([]);
    });

    it('removes an unpublished product everywhere', async () => {
      await act(cotton.id, 'unpublish');
      await get(`/products/${cotton.slug}`).expect(404);
      expect(await found({ q: `cotton ${brand}` })).not.toContain(cotton.id);
      expect(await found({ category: kurtas.slug })).toEqual([linen.id]);
    });
  });

  it('does not count the web server against the per-visitor limit', async () => {
    const secret = 'e2e-internal-secret-0123456789abcdef';
    const limited = await createTestApp({ THROTTLE_LIMIT: 2, INTERNAL_API_SECRET: secret });
    // Requests of the tests above count too: start from zero.
    const redis = limited.get<Redis>(REDIS);
    const counters = await redis.keys('throttle:default:*');
    if (counters.length) await redis.del(counters);
    try {
      const statuses = async (key?: string) => {
        const results: number[] = [];
        for (let i = 0; i < 4; i += 1) {
          const req = request(limited.getHttpServer()).get(`${API}/store/sitemap`);
          results.push((await (key ? req.set('x-internal-key', key) : req)).status);
        }
        return results;
      };
      expect(await statuses(secret)).toEqual([200, 200, 200, 200]);
      expect(await statuses(`${secret}x`)).toEqual([200, 200, 429, 429]);
    } finally {
      await limited.close();
    }
  });
});
