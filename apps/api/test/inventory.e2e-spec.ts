import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ActorType,
  ErrorCode,
  InventoryLimits,
  InventoryMovementType,
  InventoryReferenceType,
  Permission,
  StockLevel,
  SystemRole,
} from '@storeapp/shared';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { uuidv7 } from '../src/core/database/uuid';
import { DomainError } from '../src/core/http/domain-error';
import { TransactionService } from '../src/core/state-machine/transaction.service';
import { type ProductDto } from '../src/modules/catalog/dto/product.dto';
import { InventoryLedgerService } from '../src/modules/inventory/services/inventory-ledger.service';
import {
  InventoryService,
  type StockChange,
} from '../src/modules/inventory/services/inventory.service';
import { createCategory, createSimpleProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import {
  API,
  auditEntries,
  createRole,
  createStaff,
  signIn,
  type StaffSession,
} from './support/staff';

const UNKNOWN_ID = '01890000-0000-7000-8000-000000000000';
const { MANUAL_ADJUSTMENT, DAMAGED_WRITE_OFF, SALE } = InventoryMovementType;

describe('Inventory (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: StaffSession;
  let inventory: InventoryService;
  let category: string;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    inventory = app.get(InventoryService);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    category = await createCategory(admin);
  });
  afterAll(() => app.close());

  const variantId = (product: ProductDto) => product.variants[0]!.id;
  const adjust = (body: object, key = unique('adjustment-key-'), session = admin) =>
    session
      .post('/admin/inventory/adjustments', {
        type: MANUAL_ADJUSTMENT,
        reason: 'Counted',
        ...body,
      })
      .set('Idempotency-Key', key);
  /** What placing an order will do. */
  const sell = (changes: StockChange[]) =>
    app.get(TransactionService).run(({ manager }) =>
      inventory.change(manager, changes, {
        type: SALE,
        actor: { type: ActorType.SYSTEM },
        reference: { type: InventoryReferenceType.ORDER, id: uuidv7() },
      }),
    );
  const state = async (id: string) => {
    const [row] = (await db.query(
      `SELECT v.stock, p.has_stock,
              (SELECT sum(quantity_delta)::int FROM inventory_movements WHERE variant_id = v.id) AS ledger
         FROM product_variants v JOIN products p ON p.id = v.product_id WHERE v.id = $1`,
      [id],
    )) as { stock: number; has_stock: boolean; ledger: number }[];
    return row!;
  };

  describe('concurrent changes', () => {
    it('never sells more than there is', async () => {
      const id = variantId(await createSimpleProduct(admin, category, { stock: 10 }));
      const results = await Promise.allSettled(
        Array.from({ length: 40 }, () => sell([{ variantId: id, delta: -1 }])),
      );
      const refused = results.flatMap((r) =>
        r.status === 'rejected' ? [(r.reason as DomainError).code] : [],
      );
      expect(refused).toEqual(Array(30).fill(ErrorCode.INSUFFICIENT_STOCK));
      expect(await state(id)).toEqual({ stock: 0, has_stock: false, ledger: 0 });
      const after = (await db.query(
        `SELECT stock_after FROM inventory_movements WHERE variant_id = $1 AND type = 'SALE' ORDER BY id`,
        [id],
      )) as { stock_after: number }[];
      expect(after.map((r) => r.stock_after)).toEqual([9, 8, 7, 6, 5, 4, 3, 2, 1, 0]);
    });

    it('the database refuses a negative stock whatever the code does', async () => {
      const id = variantId(await createSimpleProduct(admin, category, { stock: 1 }));
      await expect(
        db.query(`UPDATE product_variants SET stock = stock - 2 WHERE id = $1`, [id]),
      ).rejects.toThrow('ck_product_variants_stock');
    });

    it('orders with the same lines in any order never deadlock', async () => {
      const a = variantId(await createSimpleProduct(admin, category, { stock: 20 }));
      const b = variantId(await createSimpleProduct(admin, category, { stock: 20 }));
      const lines = [
        { variantId: a, delta: -1 },
        { variantId: b, delta: -1 },
      ];
      await Promise.all(
        Array.from({ length: 20 }, (_, i) => sell(i % 2 ? lines : [...lines].reverse())),
      );
      expect((await state(a)).stock).toBe(0);
      expect((await state(b)).stock).toBe(0);
    });

    it('sales and product edits at once neither deadlock nor lose a change', async () => {
      const product = await createSimpleProduct(admin, category, { stock: 10 });
      const id = variantId(product);
      const edits = Array.from({ length: 10 }, async (_, i) => {
        const res = await admin.post(`/admin/products/${product.id}/variants/bulk`, {
          variants: [{ id, version: 1 }],
          price: 1000 + i,
        });
        return res.status;
      });
      const sales = Array.from({ length: 10 }, () => sell([{ variantId: id, delta: -1 }]));
      await Promise.all(sales);
      const statuses = await Promise.all(edits);
      expect(statuses.filter((s) => s === 200)).toHaveLength(1);
      expect(statuses.filter((s) => s === 409)).toHaveLength(9);
      expect(await state(id)).toEqual({ stock: 0, has_stock: false, ledger: 0 });
    });
  });

  describe('change', () => {
    it('takes every line or none', async () => {
      const a = variantId(await createSimpleProduct(admin, category, { stock: 5 }));
      const b = variantId(await createSimpleProduct(admin, category, { stock: 1 }));
      await expect(
        sell([
          { variantId: a, delta: -2 },
          { variantId: b, delta: -2 },
        ]),
      ).rejects.toMatchObject({
        code: ErrorCode.INSUFFICIENT_STOCK,
        details: [{ field: 'delta', variantId: b, available: 1 }],
      });
      expect(await state(a)).toMatchObject({ stock: 5, ledger: 5 });
    });

    it('adds up several lines of one variant', async () => {
      const id = variantId(await createSimpleProduct(admin, category, { stock: 3 }));
      await expect(
        sell([
          { variantId: id, delta: -2 },
          { variantId: id, delta: -2 },
        ]),
      ).rejects.toMatchObject({ code: ErrorCode.INSUFFICIENT_STOCK });
      await sell([
        { variantId: id, delta: -2 },
        { variantId: id, delta: -1 },
      ]);
      expect(await state(id)).toEqual({ stock: 0, has_stock: false, ledger: 0 });
    });
  });

  describe('adjustments', () => {
    it('correct the stock, with a movement and an audit entry', async () => {
      const id = variantId(await createSimpleProduct(admin, category));
      const added = await adjust({ variantId: id, delta: 7 }).expect(201);
      expect(added.body.data).toMatchObject({ variantId: id, stock: 7 });
      expect(await state(id)).toEqual({ stock: 7, has_stock: true, ledger: 7 });
      await adjust({ variantId: id, delta: -2, type: DAMAGED_WRITE_OFF, reason: 'Torn' }).expect(
        201,
      );
      const [entry] = await auditEntries(db, 'inventory.adjust', id);
      expect(entry).toMatchObject({
        diff: { stock: { before: 7, after: 5 } },
        metadata: { type: DAMAGED_WRITE_OFF, reason: 'Torn' },
      });
    });

    it('a repeated request changes the stock once', async () => {
      const id = variantId(await createSimpleProduct(admin, category));
      const key = unique('double-click-key-');
      await adjust({ variantId: id, delta: 3 }, key).expect(201);
      const again = await adjust({ variantId: id, delta: 3 }, key).expect(201);
      expect(again.headers['idempotent-replayed']).toBe('true');
      expect((await state(id)).stock).toBe(3);
      await adjust({ variantId: id, delta: 4 }, key).expect(422);
    });

    it('refuses bad input', async () => {
      const id = variantId(await createSimpleProduct(admin, category, { stock: 2 }));
      for (const [body, status, code] of [
        [{ delta: 1, reason: ' ' }, 400, ErrorCode.VALIDATION_FAILED],
        [{ delta: 0 }, 400, ErrorCode.VALIDATION_FAILED],
        [{ delta: 1.5 }, 400, ErrorCode.VALIDATION_FAILED],
        [{ delta: 1, type: SALE }, 400, ErrorCode.VALIDATION_FAILED],
        [{ delta: 1, type: DAMAGED_WRITE_OFF }, 400, ErrorCode.VALIDATION_FAILED],
        [{ delta: InventoryLimits.QUANTITY_MAX }, 400, ErrorCode.VALIDATION_FAILED],
        [{ delta: -3 }, 409, ErrorCode.INSUFFICIENT_STOCK],
        [{ delta: 1, variantId: UNKNOWN_ID }, 404, ErrorCode.NOT_FOUND],
      ] as const) {
        const res = await adjust({ variantId: id, ...body }).expect(status);
        expect(res.body.error.code).toBe(code);
      }
      const res = await admin
        .post('/admin/inventory/adjustments', {
          variantId: id,
          delta: 1,
          type: MANUAL_ADJUSTMENT,
          reason: 'x',
        })
        .expect(400);
      expect(res.body.error.code).toBe(ErrorCode.IDEMPOTENCY_KEY_REQUIRED);
      expect(await state(id)).toMatchObject({ stock: 2, ledger: 2 });
    });

    it('viewing and adjusting are separate permissions', async () => {
      const id = variantId(await createSimpleProduct(admin, category, { stock: 2 }));
      const picker = await signIn(
        app,
        (await createStaff(db, { roles: [SystemRole.PICKER] })).email,
      );
      await picker.get('/admin/inventory').expect(200);
      await picker.get(`/admin/inventory/${id}/movements`).expect(200);
      await adjust({ variantId: id, delta: 1 }, undefined, picker).expect(403);
      const code = unique('CAT').toUpperCase();
      await createRole(db, code, [Permission.CATALOG_MANAGE]);
      const editor = await signIn(app, (await createStaff(db, { roles: [code] })).email);
      await editor.get('/admin/inventory').expect(403);
      await request(app.getHttpServer()).get(`${API}/admin/inventory`).expect(401);
    });
  });

  describe('lists', () => {
    it('finds variants by stock level, with the level that applies', async () => {
      // Well above whatever default other suites saved in the settings.
      const own = await createSimpleProduct(admin, category, { stock: 500 });
      const [variant] = own.variants;
      const find = async (level: StockLevel) =>
        (await admin.get(`/admin/inventory?level=${level}&search=${variant!.sku}`).expect(200)).body
          .data;
      expect(await find(StockLevel.IN_STOCK)).toHaveLength(1);
      await admin
        .patch(`/admin/products/${own.id}/variants/${variant!.id}`, {
          version: 1,
          lowStockThreshold: 600,
        })
        .expect(200);
      expect(await find(StockLevel.LOW)).toMatchObject([
        { variantId: variant!.id, stock: 500, lowStockThreshold: 600, level: StockLevel.LOW },
      ]);
      await adjust({ variantId: variant!.id, delta: -500 }).expect(201);
      expect(await find(StockLevel.LOW)).toEqual([]);
      expect(await find(StockLevel.OUT)).toHaveLength(1);
    });

    it('pages through movements, newest first', async () => {
      const id = variantId(await createSimpleProduct(admin, category, { stock: 1 }));
      for (const delta of [2, 3, 4]) await adjust({ variantId: id, delta }).expect(201);
      const path = `/admin/inventory/${id}/movements?limit=3`;
      const first = await admin.get(path).expect(200);
      expect(first.body.data.map((m: { quantityDelta: number }) => m.quantityDelta)).toEqual([
        4, 3, 2,
      ]);
      expect(first.body.data[0]).toMatchObject({ stockAfter: 10, actorName: 'E2E Staff' });
      const second = await admin.get(`${path}&cursor=${first.body.meta.nextCursor}`).expect(200);
      expect(second.body.data).toHaveLength(1);
      expect(second.body.meta.nextCursor).toBeNull();
      await admin.get(`${path}&cursor=abc`).expect(400);
      await admin.get(`/admin/inventory/${UNKNOWN_ID}/movements`).expect(404);
    });
  });

  describe('ledger', () => {
    it('is append-only', async () => {
      await createSimpleProduct(admin, category, { stock: 1 });
      for (const sql of [
        'UPDATE inventory_movements SET quantity_delta = 5',
        'DELETE FROM inventory_movements',
        'TRUNCATE inventory_movements',
      ]) {
        await expect(db.query(sql)).rejects.toThrow('permission denied');
      }
    });

    it('the nightly check finds stock changed behind its back', async () => {
      const ledger = app.get(InventoryLedgerService);
      const id = variantId(await createSimpleProduct(admin, category, { stock: 4 }));
      expect(await ledger.findMismatches()).toEqual([]);
      await db.query(`UPDATE product_variants SET stock = 9 WHERE id = $1`, [id]);
      try {
        expect(await ledger.findMismatches()).toMatchObject([
          { variantId: id, stock: 9, ledger: 4 },
        ]);
      } finally {
        await db.query(`UPDATE product_variants SET stock = 4 WHERE id = $1`, [id]);
      }
    });
  });
});
