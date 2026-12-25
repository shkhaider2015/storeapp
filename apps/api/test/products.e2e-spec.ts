import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  AttributeRole,
  AttributeType,
  ErrorCode,
  ImagePurpose,
  ImageStatus,
  Permission,
  ProductIssueCode,
  ProductStatus,
  StockLevel,
  SystemRole,
  VariantStatus,
} from '@storeapp/shared';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { type ProductDto } from '../src/modules/catalog/dto/product.dto';
import {
  assignAttributes,
  type AttributeFixture,
  createAttribute,
  createCategory,
  createImage,
  createSimpleProduct,
  isImageDeleted,
  unique,
} from './support/catalog';
import { createTestApp } from './support/create-test-app';
import {
  API,
  auditEntries,
  createRole,
  createStaff,
  signIn,
  type StaffSession,
} from './support/staff';

const { VARIANT, SPECIFICATION } = AttributeRole;
const UNKNOWN_ID = '01890000-0000-7000-8000-000000000000';

describe('Products and variants (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;
  let colour: AttributeFixture;
  let size: AttributeFixture;
  let fabric: AttributeFixture;
  let care: AttributeFixture;
  let length: AttributeFixture;
  /** Colour and Size make variants, Size is required; Fabric is a required specification. */
  let shirts: string;
  let plain: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    colour = await createAttribute(admin, AttributeType.COLOR_SWATCH, ['navy', 'red']);
    size = await createAttribute(admin, AttributeType.SELECT, ['s', 'm']);
    fabric = await createAttribute(admin, AttributeType.SELECT, ['linen', 'cotton']);
    care = await createAttribute(admin, AttributeType.TEXT);
    length = await createAttribute(admin, AttributeType.NUMBER);
    shirts = await createCategory(admin, [
      { attributeId: colour.id, role: VARIANT },
      { attributeId: size.id, role: VARIANT, isRequired: true },
      { attributeId: fabric.id, role: SPECIFICATION, isRequired: true },
      { attributeId: care.id, role: SPECIFICATION },
      { attributeId: length.id, role: SPECIFICATION },
    ]);
    plain = await createCategory(admin);
  });
  afterAll(() => app.close());

  async function create(extra: object = {}): Promise<ProductDto> {
    const res = await admin
      .post('/admin/products', {
        slug: unique('kurta-'),
        primaryCategoryId: shirts,
        nameEn: 'Linen kurta',
        nameUr: 'لینن کرتا',
        ...extra,
      })
      .expect(201);
    return res.body.data;
  }
  const load = async (id: string): Promise<ProductDto> =>
    (await admin.get(`/admin/products/${id}`).expect(200)).body.data;

  async function put(product: ProductDto, path: string, body: object, status = 200) {
    const { version } = await load(product.id);
    return admin.put(`/admin/products/${product.id}/${path}`, { version, ...body }).expect(status);
  }
  const act = async (product: ProductDto, action: string, status = 200) => {
    const { version } = await load(product.id);
    return admin.post(`/admin/products/${product.id}/${action}`, { version }).expect(status);
  };
  const setAxes = (product: ProductDto, attributeIds: string[], status = 200) =>
    put(product, 'axes', { attributeIds }, status);
  const generate = (product: ProductDto, combinations: object[], status = 201) =>
    admin.post(`/admin/products/${product.id}/variants/generate`, { combinations }).expect(status);

  /** Navy/S and Navy/M at Rs 2,500, Red/S and Red/M at Rs 3,000; ready to publish. */
  async function complete(): Promise<ProductDto> {
    const product = await create();
    await setAxes(product, [colour.id, size.id]);
    await put(product, 'specifications', {
      specifications: [{ attributeId: fabric.id, valueIds: [fabric.values[0]] }],
    });
    const res = await generate(
      product,
      colour.values.flatMap((c, i) =>
        size.values.map((s) => ({ valueIds: [c, s], price: 250_000 + i * 50_000 })),
      ),
    );
    return res.body.data;
  }

  describe('permissions', () => {
    it('view and manage are separate; others are refused', async () => {
      const code = unique('VIEW').toUpperCase();
      await createRole(db, code, [Permission.CATALOG_VIEW]);
      const viewer = await signIn(app, (await createStaff(db, { roles: [code] })).email);
      const picker = await signIn(
        app,
        (await createStaff(db, { roles: [SystemRole.PICKER] })).email,
      );
      const { id, variants } = await createSimpleProduct(admin, plain);
      for (const path of ['/admin/products', `/admin/products/${id}`]) {
        await viewer.get(path).expect(200);
        await picker.get(path).expect(403);
        await request(app.getHttpServer()).get(`${API}${path}`).expect(401);
      }
      const base = `/admin/products/${id}`;
      const variant = `${base}/variants/${variants[0]!.id}`;
      for (const res of [
        await viewer.post('/admin/products', {}),
        await viewer.patch(base, {}),
        await viewer.delete(`${base}?version=1`),
        await viewer.post(`${base}/publish`, {}),
        await viewer.post(`${base}/unpublish`, {}),
        await viewer.post(`${base}/archive`, {}),
        await viewer.post(`${base}/restore`, {}),
        await viewer.put(`${base}/specifications`, {}),
        await viewer.put(`${base}/axes`, {}),
        await viewer.put(`${base}/images`, {}),
        await viewer.post(`${base}/variants/preview`, {}),
        await viewer.post(`${base}/variants/generate`, {}),
        await viewer.post(`${base}/variants/bulk`, {}),
        await viewer.patch(variant, {}),
        await viewer.delete(`${variant}?version=1`),
        await viewer.put(`${variant}/images`, {}),
      ]) {
        expect(res.status).toBe(403);
      }
    });

    it('opening stock also needs inventory.adjust', async () => {
      const code = unique('EDIT').toUpperCase();
      await createRole(db, code, [Permission.CATALOG_VIEW, Permission.CATALOG_MANAGE]);
      const editor = await signIn(app, (await createStaff(db, { roles: [code] })).email);
      const product = await create({ primaryCategoryId: plain });
      const path = `/admin/products/${product.id}/variants/generate`;
      const variant = { valueIds: [], price: 1000 };
      await editor.post(path, { combinations: [{ ...variant, stock: 5 }] }).expect(403);
      await editor.post(path, { combinations: [{ ...variant, stock: 0 }] }).expect(201);
    });
  });

  describe('content', () => {
    it('creates a draft and edits it, with an audit trail', async () => {
      const product = await create({ nameUr: null, descriptionEn: 'Soft' });
      expect(product).toMatchObject({
        status: ProductStatus.DRAFT,
        urduComplete: false,
        minPrice: null,
        hasStock: false,
        version: 1,
      });
      const res = await admin
        .patch(`/admin/products/${product.id}`, {
          version: 1,
          nameUr: 'کرتا',
          descriptionUr: 'نرم',
          categoryIds: [plain],
        })
        .expect(200);
      expect(res.body.data).toMatchObject({ urduComplete: true, categoryIds: [plain], version: 2 });
      expect(await auditEntries(db, 'product.update', product.id)).toHaveLength(1);

      const stale = await admin
        .patch(`/admin/products/${product.id}`, { version: 1, nameEn: 'Late' })
        .expect(409);
      expect(stale.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
    });

    it('a change to child rows alone also makes older versions stale', async () => {
      const product = await create();
      await setAxes(product, [size.id]);
      await admin
        .patch(`/admin/products/${product.id}`, { version: product.version, nameEn: 'Late' })
        .expect(409);
    });

    it('refuses bad input', async () => {
      const taken = await create();
      const body = { slug: unique('x-'), primaryCategoryId: shirts, nameEn: 'X' };
      const parent = await createCategory(admin);
      await createCategory(admin, [], parent);
      for (const [change, status, field] of [
        [{ slug: 'Not A Slug' }, 400, 'slug'],
        [{ slug: taken.slug }, 409, 'slug'],
        [{ nameEn: ' ' }, 400, 'nameEn'],
        [{ primaryCategoryId: UNKNOWN_ID }, 400, 'primaryCategoryId'],
        // Has a subcategory, so it does not hold products.
        [{ primaryCategoryId: parent }, 400, 'primaryCategoryId'],
        [{ categoryIds: [shirts] }, 400, 'categoryIds'],
        [{ categoryIds: [UNKNOWN_ID] }, 400, 'categoryIds'],
        [{ price: 5 }, 400, 'price'],
      ] as const) {
        const res = await admin.post('/admin/products', { ...body, ...change }).expect(status);
        expect(res.body.error.details[0].field).toBe(field);
      }
      await admin.get(`/admin/products/${UNKNOWN_ID}`).expect(404);
      await admin.patch(`/admin/products/${UNKNOWN_ID}`, { version: 1 }).expect(404);
    });

    it('a new category drops what it does not have, but never the variants’ attributes', async () => {
      const product = await complete();
      const refused = await admin
        .patch(`/admin/products/${product.id}`, {
          version: product.version,
          primaryCategoryId: plain,
        })
        .expect(409);
      expect(refused.body.error.code).toBe(ErrorCode.PRODUCT_HAS_VARIANTS);

      const draft = await create();
      await setAxes(draft, [size.id]);
      const before = await put(draft, 'specifications', {
        specifications: [{ attributeId: care.id, textEn: 'Hand wash' }],
      });
      const moved = await admin
        .patch(`/admin/products/${draft.id}`, {
          version: before.body.data.version,
          primaryCategoryId: plain,
        })
        .expect(200);
      expect(moved.body.data).toMatchObject({
        axes: [],
        specifications: [],
        urduComplete: true,
      });
    });
  });

  describe('specifications', () => {
    it('stores each kind, several values included, and replaces them all', async () => {
      const product = await create();
      const res = await put(product, 'specifications', {
        specifications: [
          { attributeId: fabric.id, valueIds: [...fabric.values].reverse() },
          { attributeId: care.id, textEn: 'Hand wash', textUr: 'ہاتھ سے دھوئیں' },
          { attributeId: length.id, numberValue: 42.5 },
        ],
      });
      const byAttribute = new Map(
        (res.body.data as ProductDto).specifications.map((s) => [s.attributeId, s]),
      );
      // In the attribute's order, not the order sent.
      expect(byAttribute.get(fabric.id)!.valueIds).toEqual(fabric.values);
      expect(byAttribute.get(care.id)).toMatchObject({
        textEn: 'Hand wash',
        textUr: 'ہاتھ سے دھوئیں',
      });
      expect(byAttribute.get(length.id)!.numberValue).toBe(42.5);

      const next = await put(product, 'specifications', {
        specifications: [{ attributeId: length.id, numberValue: 40 }],
      });
      expect(next.body.data.specifications).toEqual([
        { attributeId: length.id, valueIds: [], textEn: null, textUr: null, numberValue: 40 },
      ]);
    });

    it('reports every problem with its position', async () => {
      const product = await create();
      const res = await put(
        product,
        'specifications',
        {
          specifications: [
            { attributeId: size.id, valueIds: [size.values[0]] },
            { attributeId: fabric.id, valueIds: [colour.values[0]] },
            { attributeId: care.id, numberValue: 3 },
            { attributeId: length.id },
          ],
        },
        400,
      );
      expect(res.body.error.details.map((d: { field: string }) => d.field)).toEqual([
        'specifications.0.attributeId',
        'specifications.1.valueIds.0',
        'specifications.2.numberValue',
        'specifications.3.numberValue',
      ]);
    });

    it('missing Urdu text shows in the filter', async () => {
      const product = await create();
      await put(product, 'specifications', {
        specifications: [{ attributeId: care.id, textEn: 'Hand wash' }],
      });
      const ids = async (query: string) =>
        (
          await admin.get(`/admin/products?search=${product.slug}&${query}`).expect(200)
        ).body.data.map((p: { id: string }) => p.id);
      expect(await ids('missingUrdu=true')).toEqual([product.id]);
      expect(await ids('missingUrdu=false')).toEqual([]);
      await put(product, 'specifications', { specifications: [] });
      expect(await ids('missingUrdu=true')).toEqual([]);
      expect(await ids('missingUrdu=false')).toEqual([product.id]);
    });
  });

  describe('variants', () => {
    it('previews every combination and marks the ones that exist', async () => {
      const product = await create({ slug: unique('prev-') });
      await setAxes(product, [colour.id, size.id]);
      await generate(product, [{ valueIds: [colour.values[1], size.values[0]], price: 1000 }]);
      const res = await admin
        .post(`/admin/products/${product.id}/variants/preview`, {
          // The product's axis order counts, not the order sent.
          selections: [
            { attributeId: size.id, valueIds: size.values },
            { attributeId: colour.id, valueIds: colour.values },
          ],
        })
        .expect(200);
      const rows = res.body.data as {
        sku: string;
        existingVariantId: string | null;
        values: { labelEn: string }[];
      }[];
      expect(rows.map((r) => r.values.map((v) => v.labelEn).join('/'))).toEqual([
        'navy/s',
        'navy/m',
        'red/s',
        'red/m',
      ]);
      expect(rows[0]!.sku).toBe(`${product.slug}-navy-s`.toUpperCase());
      expect(rows.map((r) => r.existingVariantId !== null)).toEqual([false, false, true, false]);
      expect((await load(product.id)).variants).toHaveLength(1);
    });

    it('refuses a preview without a value for every axis', async () => {
      const product = await create();
      await setAxes(product, [colour.id, size.id]);
      for (const selections of [
        [],
        [{ attributeId: size.id, valueIds: size.values }],
        [
          { attributeId: size.id, valueIds: size.values },
          { attributeId: colour.id, valueIds: [fabric.values[0]] },
        ],
      ]) {
        await admin
          .post(`/admin/products/${product.id}/variants/preview`, { selections })
          .expect(400);
      }
    });

    it('creates them with opening stock in the ledger and the price range on the product', async () => {
      const product = await create();
      await setAxes(product, [colour.id, size.id]);
      const res = await generate(product, [
        { valueIds: [size.values[0], colour.values[0]], price: 250_000, stock: 4 },
        { valueIds: [size.values[1], colour.values[0]], price: 300_000, compareAtPrice: 350_000 },
      ]);
      const created = res.body.data as ProductDto;
      expect(created).toMatchObject({ minPrice: 250_000, maxPrice: 300_000, hasStock: true });
      expect(created.variants.map((v) => v.values.map((x) => x.labelEn))).toEqual([
        ['navy', 's'],
        ['navy', 'm'],
      ]);
      const movements = await admin
        .get(`/admin/inventory/${created.variants[0]!.id}/movements`)
        .expect(200);
      expect(movements.body.data).toMatchObject([
        { type: 'INITIAL', quantityDelta: 4, stockAfter: 4, actorType: 'STAFF' },
      ]);
    });

    it('creates all or none', async () => {
      const product = await create();
      await setAxes(product, [size.id]);
      const taken = (await createSimpleProduct(admin, plain)).variants[0]!.sku;
      const good = { valueIds: [size.values[0]], price: 1000 };
      for (const [bad, status, field] of [
        [{ valueIds: [size.values[0]], price: 1000 }, 409, 'combinations.1.valueIds'],
        [{ valueIds: [], price: 1000 }, 400, 'combinations.1.valueIds'],
        [{ valueIds: [colour.values[0]], price: 1000 }, 400, 'combinations.1.valueIds'],
        [{ valueIds: [size.values[1]], price: 0 }, 400, 'combinations.1.price'],
        [{ valueIds: [size.values[1]], price: 10.5 }, 400, 'combinations.1.price'],
        [
          { valueIds: [size.values[1]], price: 1000, compareAtPrice: 1000 },
          400,
          'combinations.1.compareAtPrice',
        ],
        [{ valueIds: [size.values[1]], price: 1000, sku: taken }, 409, 'combinations.1.sku'],
      ] as const) {
        const res = await generate(product, [good, bad], status);
        expect(res.body.error.details[0].field).toBe(field);
      }
      expect((await load(product.id)).variants).toEqual([]);
    });

    it('one of two people creating the same combination wins', async () => {
      const product = await create();
      await setAxes(product, [size.id]);
      const body = { combinations: [{ valueIds: [size.values[0]], price: 1000 }] };
      const path = `/admin/products/${product.id}/variants/generate`;
      const statuses = await Promise.all(
        [1, 2, 3].map(async () => (await admin.post(path, body)).status),
      );
      expect(statuses.sort()).toEqual([201, 409, 409]);
      expect((await load(product.id)).variants).toHaveLength(1);
    });

    it('gives a second product a free SKU when the suggestion is taken', async () => {
      const slug = unique('sku-');
      const first = await create({ slug: `${slug}-s`, primaryCategoryId: plain });
      await generate(first, [{ valueIds: [], price: 1000 }]);
      const second = await create({ slug });
      await setAxes(second, [size.id]);
      const res = await generate(second, [{ valueIds: [size.values[0]], price: 1000 }]);
      expect(res.body.data.variants[0].sku).toBe(`${slug}-s-2`.toUpperCase());
    });

    it('edits, disables and enables one, keeping the price range right', async () => {
      const product = await complete();
      const [navyS] = product.variants;
      const path = `/admin/products/${product.id}/variants/${navyS!.id}`;
      const edited = await admin
        .patch(path, {
          version: navyS!.version,
          price: 100_000,
          sku: unique('sku-'),
          barcode: '12345',
        })
        .expect(200);
      expect(edited.body.data).toMatchObject({ minPrice: 100_000, maxPrice: 300_000 });
      const { version, sku } = edited.body.data.variants[0];
      expect(sku).toMatch(/^SKU-/);
      await admin.patch(path, { version: navyS!.version, price: 1 }).expect(409);

      const disabled = await admin
        .patch(path, { version, status: VariantStatus.DISABLED })
        .expect(200);
      expect(disabled.body.data.minPrice).toBe(250_000);
      expect(disabled.body.data.variants[0].status).toBe(VariantStatus.DISABLED);
      await admin.patch(path, { version: version + 1, status: VariantStatus.ACTIVE }).expect(200);
      const history = (await db.query(
        `SELECT event FROM status_history WHERE entity_type = 'PRODUCT_VARIANT' AND entity_id = $1
          ORDER BY id`,
        [navyS!.id],
      )) as { event: string }[];
      expect(history.map((h) => h.event)).toEqual(['DISABLE', 'ENABLE']);
    });

    it('stock cannot be edited as a field', async () => {
      const { id, variants } = await createSimpleProduct(admin, plain);
      await admin
        .patch(`/admin/products/${id}/variants/${variants[0]!.id}`, { version: 1, stock: 5 })
        .expect(400);
    });

    it('changes several at once, or none', async () => {
      const product = await complete();
      const refs = product.variants.map(({ id, version }) => ({ id, version }));
      const path = `/admin/products/${product.id}/variants/bulk`;
      await admin
        .post(path, { variants: [refs[0], { ...refs[1], version: 9 }], price: 5000 })
        .expect(409);
      expect((await load(product.id)).minPrice).toBe(250_000);
      const res = await admin
        .post(path, { variants: refs, price: 5000, compareAtPrice: 6000, weightGrams: 300 })
        .expect(200);
      expect(res.body.data).toMatchObject({ minPrice: 5000, maxPrice: 5000 });
      for (const v of res.body.data.variants) {
        expect(v).toMatchObject({ compareAtPrice: 6000, weightGrams: 300 });
      }
    });

    it('deletes one only without stock, and its combination can come back', async () => {
      const product = await create();
      await setAxes(product, [size.id]);
      const res = await generate(product, [
        { valueIds: [size.values[0]], price: 1000, stock: 1 },
        { valueIds: [size.values[1]], price: 1000 },
      ]);
      const [stocked, empty] = (res.body.data as ProductDto).variants;
      const path = (id: string) => `/admin/products/${product.id}/variants/${id}?version=1`;
      const refused = await admin.delete(path(stocked!.id)).expect(409);
      expect(refused.body.error.code).toBe(ErrorCode.VARIANT_HAS_STOCK);
      const left = await admin.delete(path(empty!.id)).expect(200);
      expect(left.body.data.variants).toHaveLength(1);
      await generate(product, [{ valueIds: [size.values[1]], price: 1000, sku: empty!.sku }]);
    });

    it('axes are fixed once there are variants, except their order', async () => {
      const product = await complete();
      const refused = await setAxes(product, [size.id], 409);
      expect(refused.body.error.code).toBe(ErrorCode.PRODUCT_HAS_VARIANTS);
      const res = await setAxes(product, [size.id, colour.id]);
      expect(res.body.data.axes.map((a: { id: string }) => a.id)).toEqual([size.id, colour.id]);
      expect(res.body.data.variants[0].values[0].labelEn).toBe('s');
      const draft = await create();
      await setAxes(draft, [fabric.id], 400);
    });
  });

  describe('images', () => {
    it('keeps the order, and deletes an image once nothing uses it', async () => {
      const product = await complete();
      const [a, b] = [await createImage(db), await createImage(db)];
      await put(product, 'images', { imageIds: [a, b] });
      const reordered = await put(product, 'images', { imageIds: [b, a] });
      expect(reordered.body.data.images.map((i: { id: string }) => i.id)).toEqual([b, a]);

      const variant = reordered.body.data.variants[0];
      await admin
        .put(`/admin/products/${product.id}/variants/${variant.id}/images`, {
          version: variant.version,
          imageIds: [a],
        })
        .expect(200);
      const without = await put(product, 'images', { imageIds: [b] });
      expect(without.body.data.variants[0].imageIds).toEqual([]);
      expect(await isImageDeleted(db, a)).toBe(true);
      expect(await isImageDeleted(db, b)).toBe(false);
    });

    it('can give every variant of a colour the same images', async () => {
      const product = await complete();
      const image = await createImage(db);
      const { body } = await put(product, 'images', { imageIds: [image] });
      const navyS = body.data.variants[0];
      const res = await admin
        .put(`/admin/products/${product.id}/variants/${navyS.id}/images`, {
          version: navyS.version,
          imageIds: [image],
          sameValueId: colour.values[0],
        })
        .expect(200);
      expect((res.body.data as ProductDto).variants.map((v) => v.imageIds.length)).toEqual([
        1, 1, 0, 0,
      ]);
    });

    it('refuses unsuitable images', async () => {
      const product = await complete();
      const wrongPurpose = await createImage(db, { purpose: ImagePurpose.CATEGORY });
      const failed = await createImage(db, { status: ImageStatus.FAILED });
      for (const id of [wrongPurpose, failed, UNKNOWN_ID]) {
        await put(product, 'images', { imageIds: [id] }, 400);
      }
      const notInGallery = await createImage(db);
      const [variant] = product.variants;
      await admin
        .put(`/admin/products/${product.id}/variants/${variant!.id}/images`, {
          version: variant!.version,
          imageIds: [notInGallery],
        })
        .expect(400);
    });

    it('alt text can be edited later', async () => {
      const id = await createImage(db);
      const res = await admin
        .patch(`/admin/images/${id}`, { altEn: 'Navy kurta', altUr: 'نیوی کرتا' })
        .expect(200);
      expect(res.body.data).toMatchObject({ altEn: 'Navy kurta', altUr: 'نیوی کرتا' });
      const brand = await createImage(db, { purpose: ImagePurpose.BRAND });
      await admin.patch(`/admin/images/${brand}`, { altEn: 'Logo' }).expect(403);
      await admin.patch(`/admin/images/${UNKNOWN_ID}`, { altEn: 'x' }).expect(404);
    });
  });

  describe('publishing', () => {
    it('lists everything that is missing', async () => {
      const product = await create({ nameUr: null });
      const codes = product.issues.map((i) => i.code);
      expect(codes).toEqual([
        ProductIssueCode.URDU_REQUIRED,
        ProductIssueCode.SPECIFICATION_REQUIRED,
        ProductIssueCode.AXIS_REQUIRED,
        ProductIssueCode.ACTIVE_VARIANT_REQUIRED,
      ]);
      const res = await act(product, 'publish', 400);
      expect(res.body.error.code).toBe(ErrorCode.PRODUCT_NOT_READY);
      expect(res.body.error.details.map((d: { rules: string[] }) => d.rules[0])).toEqual(codes);
    });

    it('goes through publish, unpublish, archive and restore', async () => {
      const product = await complete();
      expect(product.issues).toEqual([]);
      const published = (await act(product, 'publish')).body.data as ProductDto;
      expect(published.status).toBe(ProductStatus.PUBLISHED);
      expect(published.publishedAt).not.toBeNull();
      await act(product, 'publish', 409);
      expect((await act(product, 'unpublish')).body.data.status).toBe(ProductStatus.DRAFT);
      // Publishing again keeps the first date.
      const again = (await act(product, 'publish')).body.data as ProductDto;
      expect(again.publishedAt).toBe(published.publishedAt);
      expect((await act(product, 'archive')).body.data.status).toBe(ProductStatus.ARCHIVED);
      await act(product, 'publish', 409);
      expect((await act(product, 'restore')).body.data.status).toBe(ProductStatus.DRAFT);
      expect(await auditEntries(db, 'product.status_change', product.id)).toHaveLength(5);
    });

    it('a published product cannot lose what publishing needs', async () => {
      const product = await complete();
      await act(product, 'publish');
      const { version } = await load(product.id);
      for (const body of [{ nameUr: null }, { descriptionEn: 'English only' }]) {
        const res = await admin
          .patch(`/admin/products/${product.id}`, { version, ...body })
          .expect(400);
        expect(res.body.error.code).toBe(ErrorCode.PRODUCT_NOT_READY);
      }
      await put(product, 'specifications', { specifications: [] }, 400);
      const refs = product.variants.map(({ id, version: v }) => ({ id, version: v }));
      await admin
        .post(`/admin/products/${product.id}/variants/bulk`, {
          variants: refs,
          status: VariantStatus.DISABLED,
        })
        .expect(400);
      expect((await load(product.id)).variants.every((v) => v.status === 'ACTIVE')).toBe(true);
    });

    it('a new requirement of the category does not block unrelated edits', async () => {
      const category = await createCategory(admin);
      const product = await createSimpleProduct(admin, category);
      await act(product, 'publish');
      await assignAttributes(admin, category, [
        { attributeId: care.id, role: SPECIFICATION, isRequired: true },
      ]);
      const { version, issues } = await load(product.id);
      expect(issues.map((i) => i.code)).toEqual([ProductIssueCode.SPECIFICATION_REQUIRED]);
      await admin.patch(`/admin/products/${product.id}`, { version, isFeatured: true }).expect(200);
    });
  });

  describe('deleting', () => {
    it('needs the product unpublished and without stock, and frees its slug and images', async () => {
      const product = await createSimpleProduct(admin, plain, { stock: 1 });
      const image = await createImage(db);
      await put(product, 'images', { imageIds: [image] });
      const remove = async (status: number) => {
        const { version } = await load(product.id);
        return admin.delete(`/admin/products/${product.id}?version=${version}`).expect(status);
      };
      await act(product, 'publish');
      expect((await remove(409)).body.error.code).toBe(ErrorCode.PRODUCT_PUBLISHED);
      await act(product, 'unpublish');
      expect((await remove(409)).body.error.code).toBe(ErrorCode.VARIANT_HAS_STOCK);
      await admin
        .post('/admin/inventory/adjustments', {
          variantId: product.variants[0]!.id,
          delta: -1,
          type: 'MANUAL_ADJUSTMENT',
          reason: 'Counted',
        })
        .set('Idempotency-Key', unique('delete-product-key-'))
        .expect(201);
      await remove(204);
      await admin.get(`/admin/products/${product.id}`).expect(404);
      expect(await isImageDeleted(db, image)).toBe(true);
      await create({ slug: product.slug, primaryCategoryId: plain });
    });
  });

  describe('what products use stays', () => {
    it('categories, assignments and values in use cannot be taken away', async () => {
      const attribute = await createAttribute(admin, AttributeType.SELECT, ['a', 'b']);
      const other = await createAttribute(admin, AttributeType.SELECT, ['x']);
      const parent = await createCategory(admin, [
        { attributeId: attribute.id, role: VARIANT },
        { attributeId: other.id, role: SPECIFICATION },
      ]);
      const child = await createCategory(admin, [], parent);
      const product = await create({ primaryCategoryId: child });
      await setAxes(product, [attribute.id]);
      await generate(product, [{ valueIds: [attribute.values[0]], price: 1000 }]);
      await put(product, 'specifications', {
        specifications: [{ attributeId: other.id, valueIds: other.values }],
      });

      const remaining = [{ attributeId: other.id, role: SPECIFICATION }];
      const unassigned = await assignAttributes(admin, parent, remaining, 409);
      expect(unassigned.body.error).toMatchObject({
        code: ErrorCode.ATTRIBUTE_IN_USE,
        details: [{ attributeId: attribute.id, categoryId: child }],
      });
      const { body } = await admin.get(`/admin/categories/${child}`).expect(200);
      const moved = await admin
        .patch(`/admin/categories/${child}/move`, { version: body.data.version, parentId: null })
        .expect(409);
      expect(moved.body.error.code).toBe(ErrorCode.ATTRIBUTE_IN_USE);
      const deleted = await admin
        .delete(`/admin/categories/${child}?version=${body.data.version}`)
        .expect(409);
      expect(deleted.body.error.code).toBe(ErrorCode.CATEGORY_HAS_PRODUCTS);

      const value = (id: string, v: string) => `/admin/attributes/${id}/values/${v}?version=1`;
      await admin.delete(value(attribute.id, attribute.values[0]!)).expect(409);
      await admin.delete(value(other.id, other.values[0]!)).expect(409);
      await admin.delete(value(attribute.id, attribute.values[1]!)).expect(204);
    });
  });

  describe('list', () => {
    it('filters by category branch, status, stock and SKU', async () => {
      const parent = await createCategory(admin);
      const child = await createCategory(admin, [], parent);
      const low = await createSimpleProduct(admin, child, { stock: 1 });
      const plenty = await createSimpleProduct(admin, child, { stock: 500 });
      const out = await createSimpleProduct(admin, child);
      await act(plenty, 'publish');
      const listed = await create({ primaryCategoryId: plain, categoryIds: [child] });

      const ids = async (query = '') => {
        const res = await admin.get(`/admin/products?categoryId=${parent}${query}`).expect(200);
        return res.body.data.map((p: { id: string }) => p.id).sort();
      };
      const sorted = (...products: ProductDto[]) => products.map((p) => p.id).sort();
      expect(await ids()).toEqual(sorted(low, plenty, out, listed));
      expect(await ids(`&status=${ProductStatus.PUBLISHED}`)).toEqual(sorted(plenty));
      expect(await ids(`&stock=${StockLevel.LOW}`)).toEqual(sorted(low));
      expect(await ids(`&stock=${StockLevel.IN_STOCK}`)).toEqual(sorted(plenty));
      expect(await ids(`&stock=${StockLevel.OUT}`)).toEqual(sorted(out, listed));
      expect(await ids(`&search=${low.variants[0]!.sku.toLowerCase()}`)).toEqual(sorted(low));
      expect(await ids('&search=%25')).toEqual([]);

      const page = await admin
        .get(`/admin/products?categoryId=${parent}&page=2&pageSize=3`)
        .expect(200);
      expect(page.body.data).toHaveLength(1);
      expect(page.body.meta).toEqual({ page: 2, pageSize: 3, total: 4 });
      await admin.get('/admin/products?stock=SOME').expect(400);
    });

    it('summarizes variants, prices and the first image', async () => {
      const product = await complete();
      const image = await createImage(db);
      await put(product, 'images', { imageIds: [image] });
      const res = await admin.get(`/admin/products?search=${product.slug}`).expect(200);
      expect(res.body.data).toEqual([
        expect.objectContaining({
          id: product.id,
          category: expect.objectContaining({ id: shirts }),
          image: expect.objectContaining({ id: image }),
          minPrice: 250_000,
          maxPrice: 300_000,
          variantCount: 4,
          stock: 0,
          stockLevel: StockLevel.OUT,
        }),
      ]);
    });
  });
});
