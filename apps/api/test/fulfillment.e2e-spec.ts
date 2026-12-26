import type { NestExpressApplication } from '@nestjs/platform-express';
import { ErrorCode, OrderStatus, PaymentMethod, SystemRole } from '@storeapp/shared';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from '../src/core/redis/redis.module';
import { type AssigneeDto, type TaskDto } from '../src/modules/fulfillment/dto/fulfillment.dto';
import { adminOrder, placeOrder, syncMockCourier } from './support/admin-orders';
import { createPublishedProduct, unique } from './support/catalog';
import { createTestApp } from './support/create-test-app';
import {
  codeOf,
  dataOf,
  fulfillmentOf,
  PARCEL,
  tasksOf,
  Warehouse,
  type Worker,
} from './support/fulfillment';
import { stockOf } from './support/orders';
import { createRole, createStaff, signIn, type StaffSession } from './support/staff';

/** docs/03-state-machines.md §3 and docs/11-workflows.md §5. */
describe('Fulfillment (e2e)', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let redis: Redis;
  let admin: StaffSession;
  let mock: string;
  let warehouse: Warehouse;
  let shirt: { variantId: string };

  beforeAll(async () => {
    app = await createTestApp({ THROTTLE_LIMIT: 100_000 });
    db = app.get(DataSource);
    redis = app.get<Redis>(REDIS);
    admin = await signIn(app, (await createStaff(db, { roles: [SystemRole.ADMIN] })).email);
    shirt = await createPublishedProduct(db, admin, { stock: 1000 });
    mock = await syncMockCourier(app);
    warehouse = await Warehouse.open(app);
  });
  beforeEach(async () => {
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
  });
  afterAll(() => app.close());

  const confirm = async (id: string) => {
    const { version } = await adminOrder(admin, id);
    await admin.post(`/admin/orders/${id}/confirm`, { courierId: mock, version }).expect(200);
  };
  const confirmed = async (
    variantId = shirt.variantId,
    options: Parameters<typeof placeOrder>[2] = {},
  ) => {
    const order = await placeOrder(app, variantId, options);
    await confirm(order.id);
    return order;
  };
  /** Adds a second line, before it is picked. */
  const withSecond = async (id: string, variantId: string, quantity = 1) => {
    const { version } = await adminOrder(admin, id);
    await admin
      .patch(`/admin/orders/${id}`, {
        version,
        reason: 'One more',
        lines: [{ variantId, quantity }],
      })
      .expect(200);
  };
  const statusOf = async (id: string) => (await adminOrder(admin, id)).status;
  const act = (who: Worker, task: string, action: string, body?: object) =>
    who.session.post(`/admin/fulfillment/tasks/${task}/${action}`, body);
  const act2 = async (id: string, action: string, body: object = {}) => {
    const { version } = await adminOrder(admin, id);
    return admin.post(`/admin/orders/${id}/${action}`, { version, ...body });
  };

  it('takes an order from confirmed to ready, each stage by its own people', async () => {
    const order = await confirmed();
    expect(await tasksOf(admin, order.id)).toEqual(['PICK WAITING']);
    const queue = await warehouse.queue(warehouse.picker, 'pick');
    expect(queue.waiting.find((t) => t.orderId === order.id)).toMatchObject({
      orderNumber: order.orderNumber,
      lines: 1,
      units: 2,
      barred: false,
    });

    const picking = await warehouse.claim(warehouse.picker, order.id);
    expect(picking).toMatchObject({ status: 'CLAIMED', orderStatus: 'PICKING', packing: null });
    expect(picking.lines).toEqual([
      expect.objectContaining({ quantityExpected: 2, quantityChecked: 0, issue: null }),
    ]);
    // Pickers and verifiers do not see who it is for.
    expect(JSON.stringify(picking)).not.toContain(order.shopper.phone);
    const early = await act(warehouse.picker, picking.id, 'complete').expect(409);
    expect(codeOf(early)).toBe(ErrorCode.TASK_INCOMPLETE);

    await warehouse.tick(warehouse.picker, picking);
    await act(warehouse.picker, picking.id, 'complete').expect(200);
    expect(await statusOf(order.id)).toBe(OrderStatus.PICKED);
    await warehouse.check(warehouse.verifier, order.id);
    expect(await statusOf(order.id)).toBe(OrderStatus.VERIFIED);

    const packing = await warehouse.claim(warehouse.packer, order.id);
    expect(packing.packing).toMatchObject({
      recipientPhoneE164: expect.stringMatching(/^\+92/) as string,
      courier: { code: 'MOCK' },
      shipment: null,
    });
    expect(packing.packing!.amountToCollect).toBeGreaterThan(0);
    const unbooked = await act(warehouse.packer, packing.id, 'ready').expect(409);
    expect(codeOf(unbooked)).toBe(ErrorCode.BOOKING_REQUIRED);

    const asked = await warehouse.pack(warehouse.packer, order.id);
    expect(asked).toMatchObject({ ready: false, shipment: { status: 'PENDING_BOOKING' } });
    await warehouse.runBooking(order.id);
    const booking = await warehouse.packer.session
      .get(`/admin/fulfillment/tasks/${packing.id}/booking`)
      .expect(200);
    expect(booking.body.data).toMatchObject({
      ready: true,
      shipment: { status: 'BOOKED', trackingNumber: expect.stringMatching(/^MCK/) as string },
    });
    await warehouse.ready(warehouse.packer, order.id);
    expect(await statusOf(order.id)).toBe(OrderStatus.READY_FOR_COURIER);
    expect(await tasksOf(admin, order.id)).toEqual(['PICK DONE', 'VERIFY DONE', 'PACK DONE']);
  });

  describe('claiming', () => {
    it('gives a task to one of two people who take it at once', async () => {
      const order = await confirmed();
      const id = await warehouse.taskId(order.id);
      const other = await warehouse.hire(SystemRole.PICKER);
      const answers = await Promise.all(
        [warehouse.picker, other].map((who) => act(who, id, 'claim')),
      );
      expect(answers.map((res) => res.status).sort()).toEqual([200, 409]);
      expect(codeOf(answers.find((res) => res.status === 409)!)).toBe(ErrorCode.ALREADY_CLAIMED);
      const [winner, loser] =
        answers[0]!.status === 200 ? [warehouse.picker, other] : [other, warehouse.picker];
      // Again by the same one: nothing to do.
      await act(winner, id, 'claim').expect(200);
      for (const action of ['complete', 'release']) {
        const res = await act(loser, id, action).expect(403);
        expect(codeOf(res)).toBe(ErrorCode.TASK_NOT_YOURS);
      }
    });

    it('needs the permission of the stage', async () => {
      const order = await confirmed();
      const id = await warehouse.taskId(order.id);
      await act(warehouse.packer, id, 'claim').expect(403);
      await warehouse.packer.session.get(`/admin/fulfillment/tasks/${id}`).expect(403);
      await warehouse.packer.session.get('/admin/fulfillment/queues/pick').expect(403);
      await warehouse.picker.session.get('/admin/fulfillment/queues/nothing').expect(400);
      await warehouse.picker.session.get(`/admin/orders/${order.id}/fulfillment`).expect(403);
    });

    it('forgets the ticks of a released task', async () => {
      const order = await confirmed();
      const task = await warehouse.claim(warehouse.picker, order.id);
      await warehouse.tick(warehouse.picker, task);
      await act(warehouse.picker, task.id, 'release').expect(200);
      expect(await statusOf(order.id)).toBe(OrderStatus.CONFIRMED);
      const other = await warehouse.hire(SystemRole.PICKER);
      const again = await warehouse.claim(other, order.id);
      expect(again.lines[0]).toMatchObject({ quantityChecked: 0 });
    });

    it('lets ADMIN give a task to somebody else, and take it back', async () => {
      const order = await confirmed();
      const task = await warehouse.claim(warehouse.picker, order.id);
      const other = await warehouse.hire(SystemRole.PICKER);
      await act(warehouse.picker, task.id, 'assign', { staffUserId: other.id }).expect(403);
      const people = dataOf<AssigneeDto[]>(
        await admin.get(`/admin/fulfillment/tasks/${task.id}/assignees`).expect(200),
      );
      expect(people.find((p) => p.id === other.id)).toMatchObject({ eligible: true });
      expect(people.some((p) => p.id === warehouse.packer.id)).toBe(false);

      const path = `/admin/fulfillment/tasks/${task.id}`;
      await admin.post(`${path}/assign`, { staffUserId: other.id }).expect(200);
      expect((await warehouse.queue(other, 'pick')).mine.map((t) => t.id)).toContain(task.id);
      const wrong = await admin.post(`${path}/assign`, { staffUserId: warehouse.packer.id });
      expect(codeOf(wrong)).toBe(ErrorCode.STAFF_NOT_ELIGIBLE);
      // Refused as a whole: the task stays where it was.
      expect((await warehouse.queue(other, 'pick')).mine.map((t) => t.id)).toContain(task.id);
      await admin.post(`${path}/release`).expect(200);
      expect(await statusOf(order.id)).toBe(OrderStatus.CONFIRMED);
    });
  });

  describe('separation of duties', () => {
    it('never lets one person pick and verify an order, whatever their role', async () => {
      const boss = await warehouse.hire(SystemRole.SUPER_ADMIN);
      const order = await confirmed();
      await warehouse.check(boss, order.id);
      const id = await warehouse.taskId(order.id);
      const own = await act(boss, id, 'claim').expect(409);
      expect(codeOf(own)).toBe(ErrorCode.SOD_PICKER_CANNOT_VERIFY);
      const assigned = await admin.post(`/admin/fulfillment/tasks/${id}/assign`, {
        staffUserId: boss.id,
      });
      expect(codeOf(assigned)).toBe(ErrorCode.SOD_PICKER_CANNOT_VERIFY);
      const queue = await warehouse.queue(boss, 'verify');
      expect(queue.waiting.find((t) => t.id === id)).toMatchObject({ barred: true });
      await warehouse.check(warehouse.verifier, order.id);
    });

    it('holds for every round: who picked first cannot verify the second picking', async () => {
      const both = await warehouse.hire(SystemRole.PICKER, SystemRole.VERIFIER);
      const order = await confirmed();
      await warehouse.check(both, order.id);
      const { version, lines } = await adminOrder(admin, order.id);
      await admin
        .patch(`/admin/orders/${order.id}`, {
          version,
          reason: 'Fewer',
          lines: [{ itemId: lines[0]!.id, quantity: 1 }],
        })
        .expect(200);
      await warehouse.check(warehouse.picker, order.id);
      const res = await act(both, await warehouse.taskId(order.id), 'claim').expect(409);
      expect(codeOf(res)).toBe(ErrorCode.SOD_PICKER_CANNOT_VERIFY);
    });
  });

  describe('the checklist', () => {
    it('takes the SKU or the barcode of the line, and no other', async () => {
      const coded = await createPublishedProduct(db, admin);
      const barcode = `89${Date.now()}`;
      await db.query(`UPDATE product_variants SET barcode = $2 WHERE id = $1`, [
        coded.variantId,
        barcode,
      ]);
      const order = await confirmed(coded.variantId);
      const task = await warehouse.claim(warehouse.picker, order.id);
      const line = task.lines[0]!;
      expect(line.barcode).toBe(barcode);
      const path = `/admin/fulfillment/tasks/${task.id}/items/${line.itemId}`;
      const tick = (body: object) => warehouse.picker.session.patch(path, body);

      const wrong = await tick({ quantityChecked: 1, scannedValue: 'SOMETHING-ELSE' }).expect(400);
      expect(codeOf(wrong)).toBe(ErrorCode.SCAN_MISMATCH);
      await tick({ quantityChecked: 1, scannedValue: ` ${line.sku.toLowerCase()} ` }).expect(200);
      const res = await tick({ quantityChecked: 2, scannedValue: barcode }).expect(200);
      expect(dataOf<TaskDto>(res).lines[0]).toMatchObject({ quantityChecked: 2 });
      await tick({ quantityChecked: 3 }).expect(400);
      await tick({ quantityChecked: -1 }).expect(400);
      // A line of another task.
      await warehouse.picker.session
        .patch(`/admin/fulfillment/tasks/${task.id}/items/${line.orderItemId}`, {
          quantityChecked: 1,
        })
        .expect(404);
    });
  });

  describe('a mismatch', () => {
    const twoLines = async () => {
      const cap = await createPublishedProduct(db, admin);
      const order = await placeOrder(app, shirt.variantId);
      await withSecond(order.id, cap.variantId);
      await confirm(order.id);
      return order;
    };

    it('goes back to the same picker, who only looks at the wrong line again', async () => {
      const order = await twoLines();
      await warehouse.check(warehouse.picker, order.id);
      const verifying = await warehouse.claim(warehouse.verifier, order.id);
      const wrong = verifying.lines[1]!;
      const body = {
        items: [{ itemId: wrong.itemId, reason: 'MISMATCH_WRONG_ITEM', note: 'A blue one' }],
        note: 'Look again',
      };
      await act(warehouse.verifier, verifying.id, 'mismatch', { items: [] }).expect(400);
      await act(warehouse.verifier, verifying.id, 'mismatch', body).expect(200);

      expect(await statusOf(order.id)).toBe(OrderStatus.PICKING);
      expect(await tasksOf(admin, order.id)).toEqual([
        'PICK DONE',
        'VERIFY REJECTED',
        'PICK CLAIMED',
      ]);
      const mine = (await warehouse.queue(warehouse.picker, 'pick')).mine;
      const again = mine.find((t) => t.orderId === order.id)!;
      expect(again).toMatchObject({ round: 2, mismatch: true });
      const res = await warehouse.picker.session
        .get(`/admin/fulfillment/tasks/${again.id}`)
        .expect(200);
      const task = dataOf<TaskDto>(res);
      expect(task.mismatchNote).toBe('Look again');
      expect(task.lines.map((l) => [l.quantityChecked, l.previous])).toEqual([
        [2, null],
        [0, { reason: 'MISMATCH_WRONG_ITEM', note: 'A blue one' }],
      ]);
      await warehouse.tick(warehouse.picker, task);
      await act(warehouse.picker, task.id, 'complete').expect(200);
      // The verifier who found it may check it again.
      await warehouse.check(warehouse.verifier, order.id);
      expect(await statusOf(order.id)).toBe(OrderStatus.VERIFIED);
    });

    it('waits for another picker when the first one is gone, but not for the verifier', async () => {
      const leaving = await warehouse.hire(SystemRole.PICKER);
      const both = await warehouse.hire(SystemRole.PICKER, SystemRole.VERIFIER);
      const order = await confirmed();
      await warehouse.check(leaving, order.id);
      const verifying = await warehouse.claim(both, order.id);
      await db.query(`UPDATE staff_users SET status = 'DEACTIVATED' WHERE id = $1`, [leaving.id]);
      await act(both, verifying.id, 'mismatch', {
        items: [{ itemId: verifying.lines[0]!.itemId, reason: 'MISSING' }],
      }).expect(200);
      expect(await statusOf(order.id)).toBe(OrderStatus.CONFIRMED);
      expect((await tasksOf(admin, order.id)).at(-1)).toBe('PICK WAITING');
      const res = await act(both, await warehouse.taskId(order.id), 'claim').expect(409);
      expect(codeOf(res)).toBe(ErrorCode.SOD_PICKER_CANNOT_VERIFY);
      const task = await warehouse.claim(warehouse.picker, order.id);
      expect(task.lines[0]!.previous).toMatchObject({ reason: 'MISSING' });
    });
  });

  describe('holds', () => {
    it.each([OrderStatus.PICKING, OrderStatus.VERIFYING, OrderStatus.PACKING])(
      'goes on in %s with the same person',
      async (status) => {
        const order = await confirmed();
        await warehouse.advance(order.id, status);
        const id = await warehouse.taskId(order.id);
        expect((await act2(order.id, 'hold', { note: 'Customer called' })).status).toBe(200);
        expect((await tasksOf(admin, order.id)).at(-1)).toMatch(/BLOCKED$/);
        const who = {
          PICKING: warehouse.picker,
          VERIFYING: warehouse.verifier,
          PACKING: warehouse.packer,
        }[status];
        const stopped = await act(who, id, 'release').expect(409);
        expect(codeOf(stopped)).toBe(ErrorCode.TASK_NOT_OPEN);

        expect((await act2(order.id, 'release-hold')).status).toBe(200);
        expect(await adminOrder(admin, order.id)).toMatchObject({ status, heldFromStatus: null });
        expect(await warehouse.taskId(order.id)).toBe(id);
        expect((await tasksOf(admin, order.id)).at(-1)).toMatch(/CLAIMED$/);
      },
    );

    it('goes to the queue of the stage when the person is gone meanwhile', async () => {
      const leaving = await warehouse.hire(SystemRole.PICKER);
      const order = await confirmed();
      await warehouse.claim(leaving, order.id);
      await act2(order.id, 'hold', { note: 'Wait' });
      await db.query(`UPDATE staff_users SET status = 'DEACTIVATED' WHERE id = $1`, [leaving.id]);
      expect((await act2(order.id, 'release-hold')).status).toBe(200);
      expect(await statusOf(order.id)).toBe(OrderStatus.CONFIRMED);
      expect((await tasksOf(admin, order.id)).at(-1)).toBe('PICK WAITING');
      await warehouse.check(warehouse.picker, order.id);
    });

    it('is picked from the start when the items changed on hold', async () => {
      const order = await confirmed();
      await warehouse.advance(order.id, OrderStatus.VERIFYING);
      await act2(order.id, 'hold', { note: 'Wants less' });
      const { version, lines } = await adminOrder(admin, order.id);
      await admin
        .patch(`/admin/orders/${order.id}`, {
          version,
          reason: 'Less',
          lines: [{ itemId: lines[0]!.id, quantity: 1 }],
        })
        .expect(200);
      expect(await statusOf(order.id)).toBe(OrderStatus.ON_HOLD);
      expect((await act2(order.id, 'release-hold')).status).toBe(200);
      expect(await statusOf(order.id)).toBe(OrderStatus.CONFIRMED);
      const task = await warehouse.claim(warehouse.picker, order.id);
      expect(task).toMatchObject({ round: 2, lines: [{ quantityExpected: 1 }] });
    });
  });

  it('ends the open task when the order is cancelled', async () => {
    const order = await confirmed();
    await warehouse.claim(warehouse.picker, order.id);
    const res = await act2(order.id, 'cancel', { reasonCode: 'CUSTOMER_REQUEST' });
    expect(res.status).toBe(200);
    expect(await tasksOf(admin, order.id)).toEqual(['PICK CANCELLED']);
  });

  describe('a line that cannot be picked', () => {
    /** An order for all `stock` units, claimed, with `quantity` of them reported. */
    const reported = async (
      type: 'OUT_OF_STOCK' | 'DAMAGED',
      { stock = 2, quantity = 1, method = PaymentMethod.COD as PaymentMethod } = {},
    ) => {
      const item = await createPublishedProduct(db, admin, { stock });
      const order = await confirmed(item.variantId, { quantity: 2, method });
      const task = await warehouse.claim(warehouse.picker, order.id);
      await warehouse.tick(warehouse.picker, task);
      const res = await warehouse.picker.session
        .post(`/admin/fulfillment/tasks/${task.id}/items/${task.lines[0]!.itemId}/issue`, {
          type,
          quantity,
          note: 'Shelf A3',
        })
        .expect(200);
      return { item, order, task: dataOf<TaskDto>(res) };
    };
    const resolve = async (id: string, body: object, as = admin) => {
      const { version } = await adminOrder(admin, id);
      const { issues } = await fulfillmentOf(admin, id);
      return as.post(`/admin/orders/${id}/issues/${issues[0]!.id}/resolve`, { version, ...body });
    };
    /** What the ledger adds up to is what the variant has. */
    const ledgerOf = async (variantId: string) => {
      const rows = (await db.query(
        `SELECT type, quantity_delta AS delta FROM inventory_movements
          WHERE variant_id = $1 ORDER BY id`,
        [variantId],
      )) as { type: string; delta: number }[];
      expect(rows.reduce((sum, row) => sum + row.delta, 0)).toBe(await stockOf(db, variantId));
      return rows.map((row) => `${row.type} ${row.delta}`);
    };

    it('replaces a damaged unit from stock and goes on', async () => {
      const { item, order, task } = await reported('DAMAGED', { stock: 5 });
      expect(task).toMatchObject({ status: 'CLAIMED', orderStatus: 'PICKING' });
      expect(await stockOf(db, item.variantId)).toBe(2);
      expect((await ledgerOf(item.variantId)).at(-1)).toBe('DAMAGED_WRITE_OFF -1');
      expect((await fulfillmentOf(admin, order.id)).issues).toEqual([
        expect.objectContaining({ status: 'RESOLVED', resolution: 'REPLACED_FROM_STOCK' }),
      ]);
      await act(warehouse.picker, task.id, 'complete').expect(200);
    });

    it('stops the order until ADMIN decides, and only that decision goes on', async () => {
      const { order, task } = await reported('OUT_OF_STOCK');
      expect(task).toMatchObject({
        status: 'BLOCKED',
        orderStatus: 'ON_HOLD',
        lines: [{ quantityChecked: 1, issue: 'OUT_OF_STOCK', issueNote: 'Shelf A3' }],
      });
      const released = await act2(order.id, 'release-hold');
      expect(codeOf(released)).toBe(ErrorCode.FULFILLMENT_ISSUE_OPEN);
      const { version, lines } = await adminOrder(admin, order.id);
      const edited = await admin.patch(`/admin/orders/${order.id}`, {
        version,
        reason: 'Around it',
        lines: [{ itemId: lines[0]!.id, quantity: 1 }],
      });
      expect(codeOf(edited)).toBe(ErrorCode.FULFILLMENT_ISSUE_OPEN);

      expect((await resolve(order.id, { resolution: 'WAIT_FOR_RESTOCK' })).status).toBe(400);
      const waiting = await resolve(order.id, {
        resolution: 'WAIT_FOR_RESTOCK',
        note: 'Friday',
      });
      expect(waiting.body.data.issues[0]).toMatchObject({
        status: 'OPEN',
        resolution: 'WAIT_FOR_RESTOCK',
        resolutionNote: 'Friday',
      });
      expect(await statusOf(order.id)).toBe(OrderStatus.ON_HOLD);

      expect((await resolve(order.id, { resolution: 'FOUND' })).status).toBe(200);
      expect(await statusOf(order.id)).toBe(OrderStatus.PICKING);
      expect(await warehouse.taskId(order.id)).toBe(task.id);
      await warehouse.tick(warehouse.picker, task);
      await act(warehouse.picker, task.id, 'complete').expect(200);
    });

    it.each([
      ['OUT_OF_STOCK', 'MANUAL_ADJUSTMENT -1'],
      ['DAMAGED', 'DAMAGED_WRITE_OFF -1'],
    ] as const)(
      'cancels the units (%s): the total goes down and the ledger is true',
      async (type, movement) => {
        const { item, order } = await reported(type);
        const before = await adminOrder(admin, order.id);
        const res = await resolve(order.id, { resolution: 'LINE_CANCELLED', note: 'Agreed' });
        expect(res.status).toBe(200);
        const after = await adminOrder(admin, order.id);
        expect(after).toMatchObject({ status: 'PICKING', heldFromStatus: null });
        expect(after.amounts.total).toBe(before.amounts.total - 100_000);
        expect(await stockOf(db, item.variantId)).toBe(0);
        expect((await ledgerOf(item.variantId)).slice(-2)).toEqual(['ORDER_EDIT 1', movement]);
        // The same picker goes on, with what they found already.
        expect(await tasksOf(admin, order.id)).toEqual(['PICK CANCELLED', 'PICK CLAIMED']);
        const id = await warehouse.taskId(order.id);
        const task = await warehouse.picker.session
          .get(`/admin/fulfillment/tasks/${id}`)
          .expect(200);
        expect(task.body.data.lines).toMatchObject([{ quantityExpected: 1, quantityChecked: 1 }]);
        await act(warehouse.picker, id, 'complete').expect(200);
      },
    );

    it('substitutes another variant, and asks how to collect a higher price', async () => {
      const dearer = await createPublishedProduct(db, admin, { stock: 4, price: 150_000 });
      const { item, order } = await reported('OUT_OF_STOCK', { method: PaymentMethod.ONLINE });
      const body = { resolution: 'SUBSTITUTED', variantId: dearer.variantId };
      expect((await resolve(order.id, { resolution: 'SUBSTITUTED' })).status).toBe(400);
      const undecided = await resolve(order.id, body);
      expect(codeOf(undecided)).toBe(ErrorCode.BALANCE_DECISION_REQUIRED);
      expect(await statusOf(order.id)).toBe(OrderStatus.ON_HOLD);

      const res = await resolve(order.id, { ...body, balanceChoice: 'COLLECT_DIFFERENCE' });
      expect(res.status).toBe(200);
      const after = await adminOrder(admin, order.id);
      expect(after.lines.map((l) => l.quantity)).toEqual([1, 1]);
      expect(after.amounts.amountToCollect).toBe(50_000);
      expect(await stockOf(db, item.variantId)).toBe(0);
      expect(await stockOf(db, dearer.variantId)).toBe(3);
      await ledgerOf(item.variantId);
      const id = await warehouse.taskId(order.id);
      const task = dataOf<TaskDto>(
        await warehouse.picker.session.get(`/admin/fulfillment/tasks/${id}`).expect(200),
      );
      expect(task.lines.map((l) => [l.quantityChecked, l.quantityExpected])).toEqual([
        [1, 1],
        [0, 1],
      ]);
    });

    it('cancels the order; only the units that exist come back', async () => {
      const { item, order } = await reported('OUT_OF_STOCK');
      expect((await resolve(order.id, { resolution: 'ORDER_CANCELLED' })).status).toBe(200);
      expect(await adminOrder(admin, order.id)).toMatchObject({
        status: 'CANCELLED',
        cancellation: { reasonCode: 'OUT_OF_STOCK' },
      });
      expect(await stockOf(db, item.variantId)).toBe(1);
      expect((await ledgerOf(item.variantId)).slice(-2)).toEqual([
        'CANCELLATION_RELEASE 2',
        'MANUAL_ADJUSTMENT -1',
      ]);
      const { issues } = await fulfillmentOf(admin, order.id);
      expect(issues[0]).toMatchObject({ status: 'RESOLVED', resolution: 'ORDER_CANCELLED' });
    });

    it('needs orders.hold, and orders.edit to change the items', async () => {
      const { order } = await reported('OUT_OF_STOCK');
      const staffWith = async (...permissions: string[]) => {
        const code = unique('ISSUE_').toUpperCase();
        await createRole(db, code, permissions);
        return signIn(app, (await createStaff(db, { roles: [code] })).email);
      };
      const viewer = await staffWith('orders.view');
      expect((await resolve(order.id, { resolution: 'FOUND' }, viewer)).status).toBe(403);
      const holder = await staffWith('orders.view', 'orders.hold');
      for (const resolution of ['LINE_CANCELLED', 'ORDER_CANCELLED']) {
        expect((await resolve(order.id, { resolution }, holder)).status).toBe(403);
      }
      expect((await resolve(order.id, { resolution: 'FOUND' }, holder)).status).toBe(200);
    });
  });

  it('validates the parcels', async () => {
    const order = await confirmed();
    await warehouse.advance(order.id, OrderStatus.VERIFIED);
    const task = await warehouse.claim(warehouse.packer, order.id);
    for (const packages of [[], [{ ...PARCEL, weightGrams: 0 }], Array(11).fill(PARCEL)]) {
      await act(warehouse.packer, task.id, 'packages', { packages }).expect(400);
    }
    await act(warehouse.picker, task.id, 'packages', { packages: [PARCEL] }).expect(403);
  });
});
