import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  AttributeRole,
  AttributeType,
  CatalogLimits,
  ErrorCode,
  FilterDisplay,
  Permission,
  SystemRole,
} from '@storeapp/shared';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { createTestApp } from './support/create-test-app';
import {
  API,
  auditEntries,
  createRole,
  createStaff,
  signIn,
  type StaffSession,
} from './support/staff';

interface CategoryBody {
  id: string;
  parentId: string | null;
  depth: number;
  slug: string;
  version: number;
  status: string;
  visible: boolean;
  isReturnable: boolean | null;
  effectiveReturnable: boolean;
}
interface AttributeBody {
  id: string;
  code: string;
  version: number;
  isActive: boolean;
}

const { VARIANT, SPECIFICATION } = AttributeRole;
const UNKNOWN_ID = '01890000-0000-7000-8000-000000000000';

let counter = 0;
const unique = (prefix: string) => {
  counter += 1;
  return `${prefix}${Date.now().toString(36)}${counter}`;
};

describe('Categories and attributes (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;
  let adminId: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    const user = await createStaff(db, { roles: [SystemRole.ADMIN] });
    adminId = user.id;
    admin = await signIn(app, user.email);
  });
  afterAll(async () => {
    await app.close();
  });

  async function category(
    parentId: string | null = null,
    extra: object = {},
  ): Promise<CategoryBody> {
    const res = await admin
      .post('/admin/categories', { parentId, slug: unique('c-'), nameEn: 'Category', ...extra })
      .expect(201);
    return res.body.data;
  }

  async function attribute(extra: object = {}): Promise<AttributeBody> {
    const res = await admin
      .post('/admin/attributes', {
        code: unique('a_'),
        type: AttributeType.SELECT,
        nameEn: 'Attribute',
        ...extra,
      })
      .expect(201);
    return res.body.data;
  }

  const load = async (id: string): Promise<CategoryBody> =>
    (await admin.get(`/admin/categories/${id}`).expect(200)).body.data;

  async function assign(categoryId: string, attributes: object[], status = 200) {
    const { version } = await load(categoryId);
    return admin
      .put(`/admin/categories/${categoryId}/attributes`, { version, attributes })
      .expect(status);
  }
  const use = (attributeId: string, role: AttributeRole = VARIANT, flags: object = {}) => ({
    attributeId,
    role,
    isRequired: false,
    isFilterable: false,
    ...flags,
  });

  const paths = (ids: string[]) =>
    db.query(
      `SELECT id, path::text, depth FROM categories WHERE id = ANY($1::uuid[]) ORDER BY depth`,
      [ids],
    ) as Promise<{ id: string; path: string; depth: number }[]>;
  const label = (id: string) => id.replaceAll('-', '');

  describe('permissions', () => {
    it('view and manage are separate; others are refused', async () => {
      const code = unique('VIEW').toUpperCase();
      await createRole(db, code, [Permission.CATALOG_VIEW]);
      const viewer = await signIn(app, (await createStaff(db, { roles: [code] })).email);
      const picker = await signIn(
        app,
        (await createStaff(db, { roles: [SystemRole.PICKER] })).email,
      );
      const c = await category();
      const a = await attribute();
      for (const path of [
        '/admin/categories',
        `/admin/categories/${c.id}/attributes`,
        '/admin/attributes',
        `/admin/attributes/${a.id}/values`,
      ]) {
        await viewer.get(path).expect(200);
        await picker.get(path).expect(403);
        await request(app.getHttpServer()).get(`${API}${path}`).expect(401);
      }
      for (const res of [
        await viewer.post('/admin/categories', { slug: 'x', nameEn: 'X' }),
        await viewer.patch(`/admin/categories/${c.id}`, { version: 1, nameEn: 'X' }),
        await viewer.patch(`/admin/categories/${c.id}/move`, { version: 1, parentId: null }),
        await viewer.patch('/admin/categories/reorder', { parentId: null, ids: [] }),
        await viewer.post(`/admin/categories/${c.id}/publish`, { version: 1 }),
        await viewer.post(`/admin/categories/${c.id}/unpublish`, { version: 1 }),
        await viewer.put(`/admin/categories/${c.id}/attributes`, { version: 1, attributes: [] }),
        await viewer.delete(`/admin/categories/${c.id}?version=1`),
        await viewer.post('/admin/attributes', {}),
        await viewer.patch(`/admin/attributes/${a.id}`, { version: 1 }),
        await viewer.delete(`/admin/attributes/${a.id}?version=1`),
        await viewer.post(`/admin/attributes/${a.id}/values`, {}),
        await viewer.patch(`/admin/attributes/${a.id}/values/reorder`, { ids: [] }),
        await viewer.patch(`/admin/attributes/${a.id}/values/${a.id}`, { version: 1 }),
        await viewer.delete(`/admin/attributes/${a.id}/values/${a.id}?version=1`),
      ]) {
        expect(res.status).toBe(403);
      }
    });
  });

  describe('category tree', () => {
    it('creates nested categories with paths, and audits them', async () => {
      const root = await category(null, { nameEn: '  Clothing  ' });
      const child = await category(root.id);
      expect(root).toMatchObject({
        nameEn: 'Clothing',
        depth: 0,
        status: 'DRAFT',
        isReturnable: true,
      });
      expect(child).toMatchObject({
        parentId: root.id,
        depth: 1,
        isReturnable: null,
        effectiveReturnable: true,
      });
      expect(await paths([root.id, child.id])).toEqual([
        { id: root.id, path: label(root.id), depth: 0 },
        { id: child.id, path: `${label(root.id)}.${label(child.id)}`, depth: 1 },
      ]);
      const [entry] = await auditEntries(db, 'category.create', child.id);
      expect(entry).toMatchObject({ actor_id: adminId });
      expect(entry!.after).not.toHaveProperty('path');
    });

    it('validates input, slugs and versions', async () => {
      const c = await category();
      const bad = await admin
        .post('/admin/categories', { slug: 'Not A Slug', nameEn: '   ' })
        .expect(400);
      expect(bad.body.error.details.map((d: { field: string }) => d.field).sort()).toEqual([
        'nameEn',
        'slug',
      ]);
      const taken = await admin
        .post('/admin/categories', { slug: c.slug, nameEn: 'Again' })
        .expect(409);
      expect(taken.body.error).toMatchObject({
        code: ErrorCode.CONFLICT,
        details: [{ field: 'slug', rules: ['unique'] }],
      });
      await admin
        .post('/admin/categories', { slug: unique('c-'), nameEn: 'X', parentId: UNKNOWN_ID })
        .expect(400);
      // Null is not "leave as is" for required columns.
      await admin
        .patch(`/admin/categories/${c.id}`, { version: c.version, nameEn: null })
        .expect(400);
      await admin
        .patch(`/admin/categories/${c.id}`, { version: c.version, isReturnable: null })
        .expect(400);
      await admin
        .patch(`/admin/categories/${c.id}`, { version: c.version, nameEn: 'New' })
        .expect(200);
      const stale = await admin
        .patch(`/admin/categories/${c.id}`, { version: c.version, nameEn: 'Old' })
        .expect(409);
      expect(stale.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
      await admin.get(`/admin/categories/${UNKNOWN_ID}`).expect(404);
    });

    it('moves a whole subtree and keeps what the root inherited', async () => {
      const a = await category(null, { isReturnable: false });
      const b = await category(a.id);
      const c = await category(b.id);
      const target = await category();

      const moved = (
        await admin
          .patch(`/admin/categories/${b.id}/move`, { version: b.version, parentId: target.id })
          .expect(200)
      ).body.data;
      expect(moved).toMatchObject({ parentId: target.id, depth: 1, effectiveReturnable: true });
      expect((await paths([c.id]))[0]).toMatchObject({
        path: [target, b, c].map((x) => label(x.id)).join('.'),
        depth: 2,
      });

      // Under `a` again, then to the top level: "not returnable" was inherited, so it stays.
      const back = await admin
        .patch(`/admin/categories/${b.id}/move`, { version: moved.version, parentId: a.id })
        .expect(200);
      const top = await admin
        .patch(`/admin/categories/${b.id}/move`, {
          version: back.body.data.version,
          parentId: null,
        })
        .expect(200);
      expect(top.body.data).toMatchObject({ depth: 0, isReturnable: false });
      expect((await paths([c.id]))[0]).toMatchObject({
        path: `${label(b.id)}.${label(c.id)}`,
        depth: 1,
      });
    });

    it('refuses moves into itself, below itself, too deep, or without a parentId', async () => {
      const chain = [await category()];
      while (chain.length < CatalogLimits.CATEGORY_LEVELS_MAX) {
        chain.push(await category(chain.at(-1)!.id));
      }
      const root = chain[0]!;
      const move = (c: CategoryBody, parentId: string) =>
        admin.patch(`/admin/categories/${c.id}/move`, { version: c.version, parentId });
      for (const parent of [root, chain[2]!]) {
        const res = await move(root, parent.id).expect(409);
        expect(res.body.error.code).toBe(ErrorCode.CATEGORY_MOVE_INVALID);
      }
      const tooDeep = await admin
        .post('/admin/categories', { parentId: chain.at(-1)!.id, slug: unique('c-'), nameEn: 'X' })
        .expect(409);
      expect(tooDeep.body.error.code).toBe(ErrorCode.CATEGORY_MOVE_INVALID);
      await move(root, (await category()).id).expect(409);
      await admin.patch(`/admin/categories/${root.id}/move`, { version: root.version }).expect(400);
    });

    it('keeps the tree valid when two categories are moved into each other at once', async () => {
      const a = await category();
      const b = await category();
      const results = await Promise.all([
        admin.patch(`/admin/categories/${a.id}/move`, { version: a.version, parentId: b.id }),
        admin.patch(`/admin/categories/${b.id}/move`, { version: b.version, parentId: a.id }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    });

    it('reorders siblings and detects a stale list', async () => {
      const root = await category();
      const [x, y, z] = [await category(root.id), await category(root.id), await category(root.id)];
      const order = async () =>
        ((await admin.get('/admin/categories').expect(200)).body.data as CategoryBody[])
          .filter((c) => c.parentId === root.id)
          .map((c) => c.id);
      expect(await order()).toEqual([x.id, y.id, z.id]);
      await admin
        .patch('/admin/categories/reorder', { parentId: root.id, ids: [z.id, x.id, y.id] })
        .expect(200);
      expect(await order()).toEqual([z.id, x.id, y.id]);
      const stale = await admin
        .patch('/admin/categories/reorder', { parentId: root.id, ids: [x.id, y.id] })
        .expect(409);
      expect(stale.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
    });

    it('deletes only categories without children, and frees the slug', async () => {
      const root = await category();
      const child = await category(root.id);
      const a = await attribute();
      await assign(child.id, [use(a.id)]);
      const blocked = await admin
        .delete(`/admin/categories/${root.id}?version=${root.version}`)
        .expect(409);
      expect(blocked.body.error.code).toBe(ErrorCode.CATEGORY_HAS_CHILDREN);

      const { version } = await load(child.id);
      await admin.delete(`/admin/categories/${child.id}?version=${version}`).expect(204);
      await admin.get(`/admin/categories/${child.id}`).expect(404);
      expect(await auditEntries(db, 'category.soft_delete', child.id)).toHaveLength(1);
      await category(null, { slug: child.slug });
      // The assignment went with it, so the attribute can be deleted.
      await admin.delete(`/admin/attributes/${a.id}?version=${a.version}`).expect(204);
      await admin.delete(`/admin/categories/${root.id}?version=${root.version}`).expect(204);
    });
  });

  describe('publishing (CLAUDE.md rule 23)', () => {
    it('needs Urdu, records the status change, and refuses to lose the Urdu later', async () => {
      const c = await category(null, { descriptionEn: 'Cotton shirts' });
      const missing = await admin
        .post(`/admin/categories/${c.id}/publish`, { version: c.version })
        .expect(400);
      expect(missing.body.error.code).toBe(ErrorCode.URDU_REQUIRED);
      expect(missing.body.error.details.map((d: { field: string }) => d.field)).toEqual([
        'nameUr',
        'descriptionUr',
      ]);

      const filled = await admin
        .patch(`/admin/categories/${c.id}`, {
          version: c.version,
          nameUr: 'قمیضیں',
          descriptionUr: 'سوتی قمیضیں',
        })
        .expect(200);
      const published = await admin
        .post(`/admin/categories/${c.id}/publish`, { version: filled.body.data.version })
        .expect(200);
      expect(published.body.data).toMatchObject({ status: 'PUBLISHED', visible: true });
      const [history] = await db.query(`SELECT * FROM status_history WHERE entity_id = $1`, [c.id]);
      expect(history).toMatchObject({
        entity_type: 'CATEGORY',
        from_status: 'DRAFT',
        to_status: 'PUBLISHED',
        actor_id: adminId,
      });
      expect(await auditEntries(db, 'category.status_change', c.id)).toHaveLength(1);

      const { version } = published.body.data;
      const lost = await admin
        .patch(`/admin/categories/${c.id}`, { version, nameUr: '' })
        .expect(400);
      expect(lost.body.error.code).toBe(ErrorCode.URDU_REQUIRED);
      await admin.patch(`/admin/categories/${c.id}`, { version, seoTitleEn: 'Shirts' }).expect(400);
      const again = await admin.post(`/admin/categories/${c.id}/publish`, { version }).expect(409);
      expect(again.body.error.code).toBe(ErrorCode.INVALID_STATUS_TRANSITION);

      const draft = await admin
        .post(`/admin/categories/${c.id}/unpublish`, { version })
        .expect(200);
      expect(draft.body.data).toMatchObject({ status: 'DRAFT', visible: false });
    });

    it('a published category below a draft one is not visible', async () => {
      const root = await category();
      const child = await category(root.id, { nameUr: 'قمیض' });
      const res = await admin
        .post(`/admin/categories/${child.id}/publish`, { version: child.version })
        .expect(200);
      expect(res.body.data).toMatchObject({ status: 'PUBLISHED', visible: false });
    });
  });

  describe('attributes and values', () => {
    it('checks type rules and activates only with an Urdu name', async () => {
      const post = (body: object) =>
        admin.post('/admin/attributes', { code: unique('a_'), nameEn: 'X', ...body });
      await post({ type: AttributeType.SELECT, unit: 'ml' }).expect(400);
      await post({ type: AttributeType.SELECT, filterDisplay: FilterDisplay.RANGE }).expect(400);
      await post({ type: AttributeType.TEXT, filterDisplay: FilterDisplay.CHECKBOX }).expect(400);
      await post({ type: 'BOOLEAN' }).expect(400);
      const noUrdu = await post({ type: AttributeType.SELECT, isActive: true }).expect(400);
      expect(noUrdu.body.error.code).toBe(ErrorCode.URDU_REQUIRED);

      const a = await attribute({ nameUr: 'سائز', isActive: true });
      expect(a.isActive).toBe(true);
      const taken = await post({ type: AttributeType.SELECT, code: a.code }).expect(409);
      expect(taken.body.error.details[0].field).toBe('code');
      // Code and type are fixed.
      await admin
        .patch(`/admin/attributes/${a.id}`, { version: a.version, type: 'TEXT' })
        .expect(400);
      const cleared = await admin
        .patch(`/admin/attributes/${a.id}`, { version: a.version, nameUr: null })
        .expect(400);
      expect(cleared.body.error.code).toBe(ErrorCode.URDU_REQUIRED);
      await admin
        .patch(`/admin/attributes/${a.id}`, { version: a.version, nameUr: null, isActive: false })
        .expect(200);
      await admin
        .patch(`/admin/attributes/${a.id}`, { version: a.version, nameEn: 'Stale' })
        .expect(409);
    });

    it('manages the values of each attribute type', async () => {
      const color = await attribute({ type: AttributeType.COLOR_SWATCH });
      const values = `/admin/attributes/${color.id}/values`;
      await admin.post(values, { code: 'red', labelEn: 'Red' }).expect(400);
      await admin.post(values, { code: 'red', labelEn: 'Red', colorHex: 'red' }).expect(400);
      const noUrdu = await admin
        .post(values, { code: 'red', labelEn: 'Red', colorHex: '#d9363c', isActive: true })
        .expect(400);
      expect(noUrdu.body.error.details[0].field).toBe('labelUr');
      const red = (
        await admin
          .post(values, { code: 'red', labelEn: 'Red', labelUr: 'سرخ', colorHex: '#d9363c' })
          .expect(201)
      ).body.data;
      expect(red).toMatchObject({ colorHex: '#D9363C', isActive: false });
      await admin.post(values, { code: 'red', labelEn: 'R', colorHex: '#000000' }).expect(409);
      const blue = (
        await admin.post(values, { code: 'blue', labelEn: 'Blue', colorHex: '#1f6fbf' }).expect(201)
      ).body.data;

      const active = await admin
        .patch(`${values}/${red.id}`, { version: red.version, isActive: true })
        .expect(200);
      expect(active.body.data).toMatchObject({ isActive: true, labelEn: 'Red' });
      await admin
        .patch(`${values}/${red.id}`, { version: red.version, labelEn: 'Stale' })
        .expect(409);
      const reordered = await admin
        .patch(`${values}/reorder`, { ids: [blue.id, red.id] })
        .expect(200);
      expect(reordered.body.data.map((v: { code: string }) => v.code)).toEqual(['blue', 'red']);
      await admin.patch(`${values}/reorder`, { ids: [blue.id] }).expect(409);

      await admin.delete(`${values}/${blue.id}?version=99`).expect(409);
      const current = reordered.body.data[0].version;
      await admin.delete(`${values}/${blue.id}?version=${current}`).expect(204);
      expect((await admin.get(values).expect(200)).body.data).toHaveLength(1);
      expect(await auditEntries(db, 'attribute_value.soft_delete', blue.id)).toHaveLength(1);
      // A value is only reachable through its own attribute.
      const other = await attribute();
      await admin
        .patch(`/admin/attributes/${other.id}/values/${red.id}`, { version: 2, labelEn: 'X' })
        .expect(404);

      const volume = await attribute({ type: AttributeType.NUMBER, unit: 'ml' });
      const half = await admin
        .post(`/admin/attributes/${volume.id}/values`, { numericValue: 7.5, isActive: true })
        .expect(201);
      expect(half.body.data).toMatchObject({
        code: '7_5',
        labelEn: '7.5',
        labelUr: '7.5',
        numericValue: 7.5,
      });
      await admin.post(`/admin/attributes/${volume.id}/values`, { numericValue: 7.5 }).expect(409);
      await admin.post(`/admin/attributes/${volume.id}/values`, { numericValue: -1 }).expect(400);

      const text = await attribute({ type: AttributeType.TEXT });
      await admin
        .post(`/admin/attributes/${text.id}/values`, { code: 'x', labelEn: 'X' })
        .expect(400);
    });
  });

  describe('category attributes', () => {
    it('are inherited; a subcategory may change the flags but not the role', async () => {
      const root = await category(null, { nameEn: 'Clothing' });
      const men = await category(root.id);
      const shirts = await category(men.id);
      const size = await attribute();
      const fabric = await attribute();
      await assign(root.id, [use(size.id, VARIANT, { isRequired: true })]);
      await assign(shirts.id, [use(fabric.id, SPECIFICATION, { isFilterable: true })]);

      const url = `/admin/categories/${shirts.id}/attributes`;
      const view = (await admin.get(url).expect(200)).body.data;
      expect(view.own).toMatchObject([
        { attribute: { id: fabric.id }, role: SPECIFICATION, isFilterable: true },
      ]);
      expect(view.inherited).toMatchObject([
        { attribute: { id: size.id }, role: VARIANT, isRequired: true, from: { id: root.id } },
      ]);

      const conflict = await assign(shirts.id, [use(size.id, SPECIFICATION)], 409);
      expect(conflict.body.error.code).toBe(ErrorCode.ATTRIBUTE_ROLE_CONFLICT);
      // The failed request changed nothing.
      expect((await admin.get(url).expect(200)).body.data).toEqual(view);
      // Nor can a parent take another role than a subcategory already uses.
      await assign(men.id, [use(fabric.id, VARIANT)], 409);

      await assign(men.id, [use(size.id, VARIANT, { isFilterable: true })]);
      const nearest = (await admin.get(url).expect(200)).body.data.inherited;
      expect(nearest).toMatchObject([
        { isRequired: false, isFilterable: true, from: { id: men.id } },
      ]);
      expect(
        await auditEntries(db, 'category_attribute.create', `${men.id}:${size.id}`),
      ).toHaveLength(1);
    });

    it('checks roles again when a category moves', async () => {
      const [from, to] = [await category(), await category()];
      const child = await category(from.id);
      const grandchild = await category(child.id);
      const a = await attribute();
      await assign(grandchild.id, [use(a.id, SPECIFICATION)]);
      await assign(to.id, [use(a.id, VARIANT)]);
      const res = await admin
        .patch(`/admin/categories/${child.id}/move`, { version: child.version, parentId: to.id })
        .expect(409);
      expect(res.body.error.code).toBe(ErrorCode.ATTRIBUTE_ROLE_CONFLICT);
      expect((await load(child.id)).parentId).toBe(from.id);
    });

    it('validates assignments and versions', async () => {
      const c = await category();
      const text = await attribute({ type: AttributeType.TEXT });
      const size = await attribute();
      await assign(c.id, [use(text.id, VARIANT)], 400);
      await assign(c.id, [use(text.id, SPECIFICATION, { isFilterable: true })], 400);
      await assign(c.id, [use(UNKNOWN_ID)], 400);
      await assign(c.id, [use(size.id), use(size.id)], 400);
      await assign(c.id, [{ attributeId: size.id, role: VARIANT }], 400);
      await assign(c.id, [use(size.id)]);
      const stale = await admin
        .put(`/admin/categories/${c.id}/attributes`, { version: c.version, attributes: [] })
        .expect(409);
      expect(stale.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
    });

    it('protects attributes that categories use', async () => {
      const c = await category();
      const a = await attribute();
      await assign(c.id, [use(a.id, VARIANT, { isFilterable: true })]);
      const inUse = await admin
        .delete(`/admin/attributes/${a.id}?version=${a.version}`)
        .expect(409);
      expect(inUse.body.error.code).toBe(ErrorCode.ATTRIBUTE_IN_USE);
      await admin
        .patch(`/admin/attributes/${a.id}`, {
          version: a.version,
          filterDisplay: FilterDisplay.NONE,
        })
        .expect(409);
      await assign(c.id, []);
      await admin.delete(`/admin/attributes/${a.id}?version=${a.version}`).expect(204);
      await admin.get(`/admin/attributes/${a.id}`).expect(404);
    });
  });
});
