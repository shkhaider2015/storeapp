import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, OrderStatus, SystemRole } from '@storeapp/shared';
import type Redis from 'ioredis';
import type request from 'supertest';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { type MockPdfRenderer } from '../src/modules/documents/renderers/mock-pdf.renderer';
import { PDF_RENDERER } from '../src/modules/documents/renderers/pdf-renderer.interface';
import { adminOrder, placeOrder, syncMockCourier } from './support/admin-orders';
import { createPublishedProduct } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { codeOf, Warehouse } from './support/fulfillment';
import { createStaff, signIn, type StaffSession } from './support/staff';

describe('Order documents (e2e)', () => {
  let app: NestExpressApplication;
  let admin: StaffSession;
  let mock: string;
  let warehouse: Warehouse;
  let shirt: { variantId: string };
  let pages: string[];

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    const db = app.get(DataSource);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    shirt = await createPublishedProduct(db, admin, { stock: 100 });
    mock = await syncMockCourier(app);
    warehouse = await Warehouse.open(app);
    pages = app.get<MockPdfRenderer>(PDF_RENDERER).pages;
  });
  beforeEach(async () => {
    const redis = app.get<Redis>(REDIS);
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  });
  afterAll(() => app.close());

  const confirmed = async () => {
    const order = await placeOrder(app, shirt.variantId);
    const { version } = await adminOrder(admin, order.id);
    await admin.post(`/admin/orders/${order.id}/confirm`, { courierId: mock, version }).expect(200);
    return order;
  };
  const print = (who: StaffSession, id: string, document: string) =>
    who.get(`/admin/orders/${id}/documents/${document}`);
  const isPdf = (res: request.Response, name: string) => {
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(`inline; filename="${name}"`);
    expect(res.headers['cache-control']).toContain('no-store');
  };

  it('prints both papers in both languages, once for the same content', async () => {
    const order = await confirmed();
    const before = pages.length;
    isPdf(await print(admin, order.id, 'invoice'), `invoice-${order.orderNumber}-en.pdf`);
    expect(pages.at(-1)).toContain('<html lang="en" dir="ltr">');
    await print(admin, order.id, 'invoice').expect(200);
    expect(pages).toHaveLength(before + 1);

    isPdf(
      await print(admin, order.id, 'packing-slip?lang=ur'),
      `packing-slip-${order.orderNumber}-ur.pdf`,
    );
    expect(pages.at(-1)).toContain('<html lang="ur" dir="rtl">');

    // A changed order is a new paper.
    const { version } = await adminOrder(admin, order.id);
    await admin
      .patch(`/admin/orders/${order.id}`, {
        version,
        reason: 'Free delivery',
        recipient: { fullName: 'Bilal Malik' },
        shippingFee: 0,
      })
      .expect(200);
    await print(admin, order.id, 'invoice').expect(200);
    expect(pages).toHaveLength(before + 3);
    expect(pages.at(-1)).toContain('Bilal Malik');
    await print(admin, order.id, 'invoice?lang=fr').expect(400);
    await print(admin, order.id, 'receipt').expect(404);
  });

  it('has none before the confirmation, nor for a cancelled order', async () => {
    const order = await placeOrder(app, shirt.variantId);
    const early = await print(admin, order.id, 'invoice').expect(409);
    expect(codeOf(early)).toBe(ErrorCode.DOCUMENT_NOT_AVAILABLE);
    const { version } = await adminOrder(admin, order.id);
    await admin
      .post(`/admin/orders/${order.id}/cancel`, { version, reasonCode: 'CUSTOMER_REQUEST' })
      .expect(200);
    await print(admin, order.id, 'packing-slip').expect(409);
  });

  it('gives packers the papers of the orders they pack', async () => {
    const order = await confirmed();
    await warehouse.advance(order.id, OrderStatus.VERIFIED);
    const packer = warehouse.packer.session;
    await print(packer, order.id, 'invoice').expect(404);
    await warehouse.claim(warehouse.packer, order.id);
    await print(packer, order.id, 'invoice').expect(200);
    await warehouse.pack(warehouse.packer, order.id);
    await warehouse.runBooking(order.id);
    await print(packer, order.id, 'packing-slip').expect(200);
    expect(pages.at(-1)).toMatch(/MCK\w+/);
    await warehouse.ready(warehouse.packer, order.id);
    await print(packer, order.id, 'packing-slip').expect(200);

    const other = await warehouse.hire(SystemRole.PACKER);
    await print(other.session, order.id, 'packing-slip').expect(404);
    await print(warehouse.picker.session, order.id, 'invoice').expect(403);
  });
});
