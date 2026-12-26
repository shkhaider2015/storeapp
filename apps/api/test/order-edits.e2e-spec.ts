import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  CourierAction,
  ErrorCode,
  MessageEvent,
  OrderBalanceAction,
  OrderEditPart,
  OrderStatus,
  PaymentMethod,
  SystemRole,
} from '@storeapp/shared';
import type Redis from 'ioredis';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import {
  type AdminOrderDto,
  type AdminTimelineEntryDto,
} from '../src/modules/orders/dto/admin-order.dto';
import { type OrderEditPreviewDto } from '../src/modules/orders/dto/order-edit.dto';
import {
  adminOrder,
  forceStatus,
  mockCourier,
  type PlacedOrder,
  placeOrder,
  syncMockCourier,
} from './support/admin-orders';
import { createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import { lastMessage, uniquePhone } from './support/customers';
import { fulfillmentOf, tasksOf, Warehouse } from './support/fulfillment';
import { cityId, Shopper, stockOf } from './support/orders';
import {
  API,
  auditEntries,
  createRole,
  createStaff,
  signIn,
  type StaffSession,
} from './support/staff';

/** docs/11-workflows.md §6: what staff can change in which status, and what follows. */
describe('Order edits (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let admin: StaffSession;
  let mock: string;
  let warehouse: Warehouse;
  let shirt: { variantId: string; productId: string };
  /** Few in stock. */
  let scarf: { variantId: string; productId: string };

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    shirt = await createPublishedProduct(db, admin, { stock: 1000, price: 100_000 });
    scarf = await createPublishedProduct(db, admin, { stock: 3, price: 50_000 });
    mock = await syncMockCourier(app);
    warehouse = await Warehouse.open(app);
  });
  beforeEach(async () => {
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  });
  afterAll(() => app.close());

  const place = (options: Parameters<typeof placeOrder>[2] = {}) =>
    placeOrder(app, shirt.variantId, options);
  const lineOf = async (id: string) => (await adminOrder(admin, id)).lines[0]!.id;
  const edit = async (id: string, body: object, as = admin) => {
    const { version } = await adminOrder(admin, id);
    return as.patch(`/admin/orders/${id}`, { version, reason: 'Agreed by phone', ...body });
  };
  const preview = async (id: string, body: object) =>
    (await admin.post(`/admin/orders/${id}/edit-preview`, body).expect(200)).body
      .data as OrderEditPreviewDto;
  const confirmed = async (options: Parameters<typeof placeOrder>[2] = {}) => {
    const order = await place(options);
    const { version } = await adminOrder(admin, order.id);
    await admin.post(`/admin/orders/${order.id}/confirm`, { courierId: mock, version }).expect(200);
    return order;
  };
  const lastEdit = async (id: string) => {
    const timeline = (await admin.get(`/admin/orders/${id}/timeline`).expect(200)).body
      .data as AdminTimelineEntryDto[];
    return timeline.filter((entry) => entry.kind === 'EDIT').at(-1)!.edit!;
  };
  const staffWith = async (...permissions: string[]) => {
    const code = unique('EDIT_').toUpperCase();
    await createRole(db, code, permissions);
    return signIn(app, (await createStaff(db, { roles: [code] })).email);
  };
  /** One change of each kind (the columns of the table). */
  const changes = async (id: string): Promise<Record<OrderEditPart, object>> => ({
    CONTACT: { contact: { name: 'Ayesha Malik' } },
    ADDRESS: { address: { addressLine1: 'House 7, Street 9, Johar Town' } },
    ITEMS: { lines: [{ itemId: await lineOf(id), quantity: 3 }] },
    CHARGES: { shippingFee: 0 },
  });
  const codeOf = (res: request.Response) => (res.body as { error: { code: string } }).error.code;

  describe('PENDING_PAYMENT: nothing can change', () => {
    it.each(Object.values(OrderEditPart))('refuses %s', async (part) => {
      const shopper = await (await new Shopper(app).add(shirt.variantId, 2)).prove();
      const { order } = await shopper.place(PaymentMethod.ONLINE);
      const [{ id }] = (await db.query(`SELECT id FROM orders WHERE order_number = $1`, [
        order.orderNumber,
      ])) as [{ id: string }];
      const res = await edit(id, (await changes(id))[part]);
      expect(res.status).toBe(409);
      expect(codeOf(res)).toBe(ErrorCode.ORDER_NOT_EDITABLE);
    });
  });

  describe('PENDING_CONFIRMATION, CONFIRMED, ON_HOLD: everything, in place', () => {
    const reach = async (status: OrderStatus): Promise<PlacedOrder> => {
      if (status === OrderStatus.PENDING_CONFIRMATION) return place();
      const order = await confirmed();
      if (status === OrderStatus.ON_HOLD) {
        const { version } = await adminOrder(admin, order.id);
        await admin.post(`/admin/orders/${order.id}/hold`, { note: 'Wait', version }).expect(200);
      }
      return order;
    };

    it.each([OrderStatus.PENDING_CONFIRMATION, OrderStatus.CONFIRMED, OrderStatus.ON_HOLD])(
      'changes contact, address, items and charges in %s',
      async (status) => {
        const order = await reach(status);
        const stock = await stockOf(db, shirt.variantId);
        const res = await edit(order.id, {
          contact: { name: 'Ayesha Malik', email: 'ayesha@example.com' },
          recipient: { fullName: 'Bilal Malik' },
          address: { addressLine1: 'House 7, Street 9, Johar Town', landmark: 'Near the park' },
          lines: [
            { itemId: await lineOf(order.id), quantity: 3 },
            { variantId: scarf.variantId, quantity: 1 },
          ],
          shippingFee: 15_000,
        });
        expect(res.status).toBe(200);
        const after = res.body.data as AdminOrderDto;
        expect(after).toMatchObject({
          status,
          contact: { name: 'Ayesha Malik', email: 'ayesha@example.com' },
          recipient: { fullName: 'Bilal Malik' },
          address: { addressLine1: 'House 7, Street 9, Johar Town', landmark: 'Near the park' },
          amounts: { subtotal: 350_000, shippingFee: 15_000, shippingFeeOverride: 15_000 },
        });
        expect(after.amounts.total).toBe(350_000 + 15_000 + after.amounts.codFee);
        expect(after.lines.map((l) => [l.sku.length > 0, l.quantity, l.unitPrice])).toEqual([
          [true, 3, 100_000],
          [true, 1, 50_000],
        ]);
        expect(await stockOf(db, shirt.variantId)).toBe(stock - 1);
        const [movement] = (await db.query(
          `SELECT type, quantity_delta FROM inventory_movements
            WHERE variant_id = $1 ORDER BY id DESC LIMIT 1`,
          [shirt.variantId],
        )) as { type: string; quantity_delta: number }[];
        expect(movement).toEqual({ type: 'ORDER_EDIT', quantity_delta: -1 });
        expect(await lastEdit(order.id)).toMatchObject({
          parts: Object.values(OrderEditPart),
          restarted: false,
          courierAction: CourierAction.NONE,
          balanceAction: OrderBalanceAction.COD_AMOUNT_UPDATED,
          balanceAmount: after.amounts.total,
          reason: 'Agreed by phone',
        });
      },
    );
  });

  describe('PICKING to VERIFIED: changed items are picked again', () => {
    it.each([OrderStatus.PICKING, OrderStatus.PICKED, OrderStatus.VERIFYING, OrderStatus.VERIFIED])(
      'sends the order back to CONFIRMED for an item change in %s, not for the rest',
      async (status) => {
        const order = await confirmed();
        await warehouse.advance(order.id, status);
        const contact = await edit(order.id, (await changes(order.id)).CONTACT);
        expect(contact.body.data.status).toBe(status);
        const charges = await edit(order.id, (await changes(order.id)).CHARGES);
        expect(charges.body.data.status).toBe(status);

        const items = await edit(order.id, (await changes(order.id)).ITEMS);
        expect(items.status).toBe(200);
        expect(items.body.data.status).toBe(OrderStatus.CONFIRMED);
        expect(await lastEdit(order.id)).toMatchObject({ restarted: true, parts: ['ITEMS'] });
        // Whoever had it stops, and somebody picks it from the start.
        const tasks = await tasksOf(admin, order.id);
        expect(tasks.at(-2)).toMatch(/^(PICK|VERIFY|PACK) CANCELLED$/);
        expect(tasks.at(-1)).toBe('PICK WAITING');
        const timeline = (await admin.get(`/admin/orders/${order.id}/timeline`).expect(200)).body
          .data as AdminTimelineEntryDto[];
        expect(timeline.find((e) => e.status?.event === 'EDIT_RESTART')).toMatchObject({
          status: { from: status, to: 'CONFIRMED', note: 'Agreed by phone' },
        });
      },
    );
  });

  describe('PACKING, READY_FOR_COURIER: the courier booking follows', () => {
    const current = async (id: string) =>
      (await fulfillmentOf(admin, id)).shipments.find((s) => s.status !== 'CANCELLED')!;

    it.each([OrderStatus.PACKING, OrderStatus.READY_FOR_COURIER])(
      'updates the booking for the recipient and the amount, in %s',
      async (status) => {
        const order = await confirmed();
        await warehouse.advance(order.id, status);
        const before = await current(order.id);
        const told = () => mockCourier(app).booked.get(before.trackingNumber!)!;

        // Who ordered is not the courier's business.
        const contact = await edit(order.id, { contact: { name: 'Ayesha Malik' } });
        expect(contact.body.data.status).toBe(status);
        expect((await lastEdit(order.id)).courierAction).toBe(CourierAction.NONE);

        const recipient = await edit(order.id, { recipient: { fullName: 'Bilal Malik' } });
        expect(recipient.status).toBe(200);
        // The old label is wrong: the packer prints the new one.
        expect(recipient.body.data.status).toBe(OrderStatus.PACKING);
        expect((await lastEdit(order.id)).courierAction).toBe(CourierAction.UPDATE);
        expect(told().recipient.name).toBe('Bilal Malik');
        expect(await current(order.id)).toMatchObject({ id: before.id, hasLabel: false });

        // Cash on delivery: a new fee is a new amount to collect.
        const charges = await edit(order.id, { shippingFee: 0 });
        expect((await lastEdit(order.id)).courierAction).toBe(CourierAction.UPDATE);
        const { amountToCollect } = (charges.body.data as AdminOrderDto).amounts;
        expect(told().codAmount).toBe(amountToCollect);
        expect(await current(order.id)).toMatchObject({ codAmount: amountToCollect });

        await warehouse.runBooking(order.id);
        await warehouse.ready(warehouse.packer, order.id);
      },
    );

    it.each([OrderStatus.PACKING, OrderStatus.READY_FOR_COURIER])(
      'books again for a new address, and cancels for new items, in %s',
      async (status) => {
        const order = await confirmed();
        await warehouse.advance(order.id, status);
        const before = await current(order.id);

        const address = await edit(order.id, (await changes(order.id)).ADDRESS);
        expect(address.body.data.status).toBe(OrderStatus.PACKING);
        expect((await lastEdit(order.id)).courierAction).toBe(CourierAction.REBOOK);
        expect(mockCourier(app).cancelled).toContain(before.trackingNumber);
        const again = await current(order.id);
        expect(again).toMatchObject({ status: 'PENDING_BOOKING', packages: before.packages });
        expect(again.id).not.toBe(before.id);

        // Nothing changes while the courier is being asked.
        const early = await edit(order.id, { shippingFee: 0 });
        expect(codeOf(early)).toBe(ErrorCode.BOOKING_IN_PROGRESS);
        await warehouse.runBooking(order.id);
        const rebooked = await current(order.id);
        expect(mockCourier(app).booked.get(rebooked.trackingNumber!)!.address.line1).toBe(
          'House 7, Street 9, Johar Town',
        );

        const items = await edit(order.id, {
          lines: [{ itemId: await lineOf(order.id), quantity: 1 }],
        });
        expect(items.body.data.status).toBe(OrderStatus.CONFIRMED);
        expect(await lastEdit(order.id)).toMatchObject({
          courierAction: CourierAction.CANCEL,
          restarted: true,
        });
        expect(mockCourier(app).cancelled).toContain(rebooked.trackingNumber);
        expect(await current(order.id)).toBeUndefined();
        expect((await tasksOf(admin, order.id)).at(-1)).toBe('PICK WAITING');
      },
    );

    it('books again when the courier cannot change a booking', async () => {
      const order = await confirmed();
      await warehouse.advance(order.id, OrderStatus.PACKING);
      const courier = mockCourier(app);
      const { capabilities } = courier;
      courier.capabilities = { ...capabilities, bookingUpdate: false };
      try {
        const body = { recipient: { fullName: 'Bilal Malik' } };
        expect((await preview(order.id, body)).courierAction).toBe(CourierAction.REBOOK);
        expect((await edit(order.id, body)).status).toBe(200);
        expect((await lastEdit(order.id)).courierAction).toBe(CourierAction.REBOOK);
      } finally {
        courier.capabilities = capabilities;
      }
    });

    it('changes nothing when the courier refuses', async () => {
      const order = await confirmed();
      await warehouse.advance(order.id, OrderStatus.READY_FOR_COURIER);
      const before = await adminOrder(admin, order.id);
      mockCourier(app).rejects = 'Already with the rider';
      try {
        const res = await edit(order.id, (await changes(order.id)).ADDRESS);
        expect(res.status).toBe(409);
        expect(res.body.error).toMatchObject({
          code: ErrorCode.COURIER_REQUEST_FAILED,
          details: [{ rejected: true, message: 'Already with the rider' }],
        });
      } finally {
        mockCourier(app).rejects = null;
      }
      expect(await adminOrder(admin, order.id)).toEqual(before);
      expect(await current(order.id)).toMatchObject({ status: 'BOOKED', hasLabel: true });
    });

    it('follows the courier when the edit cannot be saved after it agreed', async () => {
      const order = await confirmed();
      await warehouse.advance(order.id, OrderStatus.READY_FOR_COURIER);
      const courier = mockCourier(app);
      const cancel = courier.cancelShipment.bind(courier);
      // Somebody else changes the order while the courier is being asked.
      courier.cancelShipment = async (booking) => {
        await cancel(booking);
        await db.query(`UPDATE orders SET version = version + 1 WHERE id = $1`, [order.id]);
      };
      try {
        const res = await edit(order.id, (await changes(order.id)).ADDRESS);
        expect(codeOf(res)).toBe(ErrorCode.VERSION_CONFLICT);
      } finally {
        courier.cancelShipment = cancel;
      }
      // The booking is gone, so the parcel is back with its packer.
      expect(await current(order.id)).toBeUndefined();
      expect((await adminOrder(admin, order.id)).status).toBe(OrderStatus.PACKING);
      expect((await tasksOf(admin, order.id)).at(-1)).toBe('PACK CLAIMED');
    });

    it('leaves the booking alone when a paid order only gets a refund', async () => {
      const order = await confirmed({ method: PaymentMethod.ONLINE });
      await warehouse.advance(order.id, OrderStatus.READY_FOR_COURIER);
      const res = await edit(order.id, { shippingFee: 0 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(OrderStatus.READY_FOR_COURIER);
      expect(await lastEdit(order.id)).toMatchObject({
        courierAction: CourierAction.NONE,
        balanceAction: OrderBalanceAction.REFUND_DUE,
      });
    });
  });

  describe('HANDED_TO_COURIER and later: only through a re-attempt', () => {
    it.each([
      OrderStatus.HANDED_TO_COURIER,
      OrderStatus.IN_TRANSIT,
      OrderStatus.OUT_FOR_DELIVERY,
      OrderStatus.DELIVERY_FAILED,
    ])(
      'sends address and phone fixes to the re-attempt, and refuses the rest, in %s',
      async (status) => {
        const order = await confirmed();
        await forceStatus(db, order.id, status);
        const all = await changes(order.id);
        for (const part of [OrderEditPart.CONTACT, OrderEditPart.ADDRESS]) {
          expect(codeOf(await edit(order.id, all[part]))).toBe(ErrorCode.ORDER_EDIT_REATTEMPT_ONLY);
        }
        for (const part of [OrderEditPart.ITEMS, OrderEditPart.CHARGES]) {
          expect(codeOf(await edit(order.id, all[part]))).toBe(ErrorCode.ORDER_NOT_EDITABLE);
        }
      },
    );

    it.each([OrderStatus.DELIVERED, OrderStatus.RETURNED, OrderStatus.CANCELLED])(
      'closes %s',
      async (status) => {
        const order = await confirmed();
        await forceStatus(db, order.id, status);
        const res = await edit(order.id, (await changes(order.id)).CONTACT);
        expect(codeOf(res)).toBe(ErrorCode.ORDER_NOT_EDITABLE);
      },
    );
  });

  describe('the address and the courier', () => {
    afterEach(async () => {
      mockCourier(app).cities = null;
      await syncMockCourier(app);
    });

    it('takes the new city with its fee, and asks for a courier that serves it', async () => {
      const order = await confirmed();
      const karachi = await cityId(app, 'Karachi');
      mockCourier(app).cities = [{ code: 'L', name: 'Lahore', codAvailable: true }];
      await syncMockCourier(app);

      const planned = await preview(order.id, { address: { cityId: karachi } });
      expect(planned).toMatchObject({ parts: ['ADDRESS'], courierRequired: true });
      expect(planned.courierOptions.find((o) => o.code === 'MOCK')!.serviceability).toBe(
        'NOT_SERVED',
      );
      const refused = await edit(order.id, { address: { cityId: karachi } });
      expect(codeOf(refused)).toBe(ErrorCode.COURIER_NOT_SERVICEABLE);
      const stillNot = await edit(order.id, { address: { cityId: karachi }, courierId: mock });
      expect(codeOf(stillNot)).toBe(ErrorCode.COURIER_NOT_SERVICEABLE);

      await admin
        .put(`/admin/couriers/${mock}/coverage/${karachi}`, { override: 'ALLOW', reason: 'Yes' })
        .expect(200);
      try {
        const moved = await edit(order.id, { address: { cityId: karachi } });
        expect(moved.status).toBe(200);
        expect(moved.body.data.address).toMatchObject({ cityId: karachi, cityEn: 'Karachi' });
      } finally {
        await admin
          .put(`/admin/couriers/${mock}/coverage/${karachi}`, { override: null })
          .expect(200);
      }
    });

    it('needs no courier before confirmation, and takes none without a new city', async () => {
      const order = await place();
      const karachi = await cityId(app, 'Karachi');
      const moved = await edit(order.id, { address: { cityId: karachi } });
      expect(moved.status).toBe(200);
      const res = await edit(order.id, { contact: { name: 'Sara' }, courierId: mock });
      expect(res.status).toBe(400);
      await admin
        .post(`/admin/orders/${order.id}/edit-preview`, { address: { cityId: mock } })
        .expect(400);
    });
  });

  describe('money', () => {
    it('tells a COD customer the new total and the courier collects it', async () => {
      const order = await place();
      const res = await edit(order.id, {
        lines: [{ itemId: await lineOf(order.id), quantity: 5 }],
      });
      const { amounts } = res.body.data as AdminOrderDto;
      expect(amounts.amountToCollect).toBe(amounts.total);
      const message = (await lastMessage(app, order.shopper.phone))!;
      expect(message).toMatchObject({ event: MessageEvent.ORDER_UPDATED });
      const tracked = await request(app.getHttpServer())
        .get(
          `${API}/store/track/${(res.body.data as AdminOrderDto).trackingUrl.split('/track/')[1]}`,
        )
        .expect(200);
      expect(tracked.body.data.codAmountDue).toBe(amounts.total);
    });

    it('owes a refund when a paid order costs less', async () => {
      const order = await place({ method: PaymentMethod.ONLINE });
      const before = await adminOrder(admin, order.id);
      const res = await edit(order.id, { lines: [{ itemId: before.lines[0]!.id, quantity: 1 }] });
      expect(res.status).toBe(200);
      const after = res.body.data as AdminOrderDto;
      expect(after.amounts.refundDue).toBe(before.amounts.total - after.amounts.total);
      expect(after.paymentStatus).toBe('PAID');
      expect(await lastEdit(order.id)).toMatchObject({
        balanceAction: OrderBalanceAction.REFUND_DUE,
        balanceAmount: after.amounts.refundDue,
      });
    });

    it('asks how to collect the rest when a paid order costs more', async () => {
      const order = await place({ method: PaymentMethod.ONLINE });
      const lines = [{ itemId: await lineOf(order.id), quantity: 3 }];
      const planned = await preview(order.id, { lines });
      expect(planned).toMatchObject({
        balanceChoiceRequired: true,
        balance: { action: 'COLLECT_DIFFERENCE', amount: 100_000 },
      });
      const undecided = await edit(order.id, { lines });
      expect(undecided.status).toBe(409);
      expect(undecided.body.error).toMatchObject({
        code: ErrorCode.BALANCE_DECISION_REQUIRED,
        details: [{ field: 'balanceChoice', amount: 100_000 }],
      });
      const res = await edit(order.id, { lines, balanceChoice: 'COLLECT_DIFFERENCE' });
      expect(res.status).toBe(200);
      expect(res.body.data.amounts).toMatchObject({ amountToCollect: 100_000, refundDue: 0 });
      const tracked = await request(app.getHttpServer())
        .get(
          `${API}/store/track/${(res.body.data as AdminOrderDto).trackingUrl.split('/track/')[1]}`,
        )
        .expect(200);
      expect(tracked.body.data.codAmountDue).toBe(100_000);
    });

    it('gives a discount with orders.edit_discount only, after the coupon, and takes it back', async () => {
      const order = await place();
      const editor = await staffWith('orders.view', 'orders.edit');
      const denied = await edit(order.id, { manualDiscount: 20_000 }, editor);
      expect(denied.status).toBe(403);
      expect(denied.body.error.details[0].field).toBe('manualDiscount');
      // Without the permission, everything else still works.
      expect((await edit(order.id, { contact: { name: 'Sara' } }, editor)).status).toBe(200);

      const res = await edit(order.id, { manualDiscount: 20_000 });
      expect(res.body.data.amounts).toMatchObject({
        manualDiscount: 20_000,
        discountTotal: 20_000,
      });
      const back = await edit(order.id, { manualDiscount: 0 });
      expect(back.body.data.amounts).toMatchObject({ manualDiscount: 0, discountTotal: 0 });
      const [row] = (await db.query(
        `SELECT amount::int, created_by IS NOT NULL AS by FROM order_discounts
          WHERE order_id = $1 AND source = 'MANUAL_ADMIN'`,
        [order.id],
      )) as { amount: number; by: boolean }[];
      expect(row).toEqual({ amount: 0, by: true });
    });

    it('goes back to the rate of the city when the set fee is cleared', async () => {
      const order = await place();
      const rate = (await adminOrder(admin, order.id)).amounts.shippingFee;
      const set = await edit(order.id, { shippingFee: rate + 5_000 });
      expect(set.body.data.amounts.shippingFee).toBe(rate + 5_000);
      const cleared = await edit(order.id, { shippingFee: null });
      expect(cleared.body.data.amounts).toMatchObject({
        shippingFee: rate,
        shippingFeeOverride: null,
      });
    });
  });

  describe('the coupon', () => {
    const coupon = async (overrides: object = {}) => {
      const code = unique('ED').toUpperCase();
      await admin
        .post('/admin/coupons', {
          code,
          type: 'PERCENTAGE',
          value: 1000,
          scope: 'ALL',
          ...overrides,
        })
        .expect(201);
      return code;
    };
    const timesUsed = async (code: string) =>
      (
        (await db.query(`SELECT times_used FROM coupons WHERE code = $1`, [code])) as {
          times_used: number;
        }[]
      )[0]!.times_used;

    it('is recalculated on the new lines, even after it expired', async () => {
      const code = await coupon();
      const order = await place({ coupon: code });
      expect((await adminOrder(admin, order.id)).amounts.couponDiscount).toBe(20_000);
      await db.query(`UPDATE coupons SET ends_at = now() - interval '1 day' WHERE code = $1`, [
        code,
      ]);
      const res = await edit(order.id, {
        lines: [{ itemId: await lineOf(order.id), quantity: 4 }],
      });
      expect(res.body.data.amounts).toMatchObject({ couponCode: code, couponDiscount: 40_000 });
      const [redemption] = (await db.query(
        `SELECT discount_amount::int AS amount FROM coupon_redemptions WHERE order_id = $1`,
        [order.id],
      )) as { amount: number }[];
      expect(redemption!.amount).toBe(40_000);
    });

    it('asks to keep or remove it below its minimum', async () => {
      const code = await coupon({ minOrderValue: 150_000 });
      const order = await place({ coupon: code });
      const lines = [{ itemId: await lineOf(order.id), quantity: 1 }];
      expect(await preview(order.id, { lines })).toMatchObject({
        couponDecisionRequired: true,
        couponProblem: ErrorCode.COUPON_MIN_ORDER,
      });
      const undecided = await edit(order.id, { lines });
      expect(codeOf(undecided)).toBe(ErrorCode.DISCOUNT_DECISION_REQUIRED);

      const kept = await edit(order.id, { lines, couponDecision: 'KEEP' });
      expect(kept.body.data.amounts).toMatchObject({ couponCode: code, couponDiscount: 10_000 });
      const used = await timesUsed(code);
      // Removing it now that the minimum is not met needs no discount permission.
      const editor = await staffWith('orders.view', 'orders.edit');
      const removed = await edit(order.id, { couponDecision: 'REMOVE' }, editor);
      expect(removed.status).toBe(200);
      expect(removed.body.data.amounts).toMatchObject({
        couponCode: null,
        couponDiscount: 0,
        discountTotal: 0,
      });
      expect(await timesUsed(code)).toBe(used - 1);
    });

    it('takes orders.edit_discount to remove a coupon that still applies', async () => {
      const code = await coupon();
      const order = await place({ coupon: code });
      const editor = await staffWith('orders.view', 'orders.edit');
      expect((await edit(order.id, { couponDecision: 'REMOVE' }, editor)).status).toBe(403);
      expect((await edit(order.id, { couponDecision: 'REMOVE' })).status).toBe(200);
    });
  });

  describe('the lines', () => {
    it('keeps the price an item was sold at and sells a new one at today’s price', async () => {
      const product = await createPublishedProduct(db, admin, { stock: 50, price: 80_000 });
      const order = await placeOrder(app, product.variantId, { quantity: 1 });
      await db.query(`UPDATE product_variants SET price = 90000 WHERE id = $1`, [
        product.variantId,
      ]);
      const res = await edit(order.id, {
        lines: [
          { itemId: await lineOf(order.id), quantity: 2 },
          { variantId: shirt.variantId, quantity: 1 },
        ],
      });
      expect(res.body.data.lines.map((l: { unitPrice: number }) => l.unitPrice)).toEqual([
        80_000, 100_000,
      ]);
    });

    it('does not sell what is not in stock', async () => {
      const order = await place();
      const lines = [{ variantId: scarf.variantId, quantity: 5 }];
      const planned = await preview(order.id, { lines });
      expect(planned.lines.at(-1)).toMatchObject({
        quantity: 5,
        problem: ErrorCode.INSUFFICIENT_STOCK,
      });
      const before = await adminOrder(admin, order.id);
      expect(codeOf(await edit(order.id, { lines }))).toBe(ErrorCode.INSUFFICIENT_STOCK);
      expect((await adminOrder(admin, order.id)).version).toBe(before.version);
    });

    it('removes a line, gives its stock back and hides it from the customer', async () => {
      const order = await place();
      const belt = await createPublishedProduct(db, admin, { stock: 5, price: 30_000 });
      await edit(order.id, { lines: [{ variantId: belt.variantId, quantity: 2 }] }).then((res) =>
        expect(res.status).toBe(200),
      );
      expect(await stockOf(db, belt.variantId)).toBe(3);
      const detail = await adminOrder(admin, order.id);
      const beltLine = detail.lines.find((l) => l.variantId === belt.variantId)!;
      await edit(order.id, { lines: [{ itemId: beltLine.id, quantity: 0 }] });
      expect(await stockOf(db, belt.variantId)).toBe(5);
      expect((await adminOrder(admin, order.id)).lines.map((l) => l.quantity)).toEqual([2, 0]);
      const seen = await order.shopper.view(order.orderNumber);
      expect(seen.lines).toHaveLength(1);
    });

    it('refuses an order without items, a second line of one variant and unknown lines', async () => {
      const order = await place();
      const itemId = await lineOf(order.id);
      const empty = await edit(order.id, { lines: [{ itemId, quantity: 0 }] });
      expect(empty.status).toBe(400);
      const twice = await edit(order.id, { lines: [{ variantId: shirt.variantId, quantity: 1 }] });
      expect(twice.status).toBe(400);
      const unknown = await edit(order.id, {
        lines: [{ itemId: '00000000-0000-7000-8000-000000000000', quantity: 1 }],
      });
      expect(unknown.status).toBe(400);
      const both = await edit(order.id, {
        lines: [{ itemId, variantId: scarf.variantId, quantity: 1 }],
      });
      expect(both.status).toBe(400);
    });
  });

  describe('safety', () => {
    it('previews without writing anything', async () => {
      const order = await place();
      const before = await adminOrder(admin, order.id);
      const stock = await stockOf(db, shirt.variantId);
      const planned = await preview(order.id, {
        lines: [{ itemId: before.lines[0]!.id, quantity: 4 }],
        contact: { name: 'Someone else' },
      });
      expect(planned).toMatchObject({
        parts: ['CONTACT', 'ITEMS'],
        before: { subtotal: 200_000 },
        after: { subtotal: 400_000 },
        restart: false,
      });
      expect(await adminOrder(admin, order.id)).toEqual(before);
      expect(await stockOf(db, shirt.variantId)).toBe(stock);
    });

    it('refuses a stale version, an edit without changes or reason, and staff without orders.edit', async () => {
      const order = await place();
      const { version } = await adminOrder(admin, order.id);
      const stale = await admin
        .patch(`/admin/orders/${order.id}`, {
          version: version + 1,
          reason: 'x',
          contact: { name: 'A' },
        })
        .expect(409);
      expect(codeOf(stale)).toBe(ErrorCode.VERSION_CONFLICT);
      const same = await edit(order.id, { contact: { name: 'Ayesha Khan' } });
      expect(codeOf(same)).toBe(ErrorCode.NO_CHANGES);
      await admin
        .patch(`/admin/orders/${order.id}`, { version, contact: { name: 'A' } })
        .expect(400);
      const viewer = await staffWith('orders.view');
      await viewer
        .post(`/admin/orders/${order.id}/edit-preview`, { contact: { name: 'A' } })
        .expect(403);
      expect((await edit(order.id, { contact: { name: 'A' } }, viewer)).status).toBe(403);
    });

    it('lets one of two edits at once win', async () => {
      const order = await place();
      const { version, lines } = await adminOrder(admin, order.id);
      const body = (quantity: number) => ({
        version,
        reason: 'Race',
        lines: [{ itemId: lines[0]!.id, quantity }],
      });
      const results = await Promise.all([
        admin.patch(`/admin/orders/${order.id}`, body(3)),
        admin.patch(`/admin/orders/${order.id}`, body(4)),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const edits = (await db.query(
        `SELECT count(*)::int AS n FROM order_edits WHERE order_id = $1`,
        [order.id],
      )) as [{ n: number }];
      expect(edits[0].n).toBe(1);
    });

    it('sends the link to a new contact phone, masks it in the edit and audits the change', async () => {
      const order = await place();
      const phone = uniquePhone();
      await edit(order.id, { contact: { phone: `0${phone.slice(3)}` } }).then((res) =>
        expect(res.body.data.contact.phoneE164).toBe(phone),
      );
      expect((await lastMessage(app, phone))!.event).toBe(MessageEvent.ORDER_TRACKING_LINK);
      const change = (await lastEdit(order.id)).fields[0]!;
      expect(change.field).toBe('contactPhoneE164');
      expect(String(change.after)).not.toContain(phone.slice(-7));
      expect(await auditEntries(db, 'order.update', order.id)).not.toHaveLength(0);
      await expect(
        db.query(`UPDATE order_edits SET reason = 'x' WHERE order_id = $1`, [order.id]),
      ).rejects.toThrow();
    });
  });
});
