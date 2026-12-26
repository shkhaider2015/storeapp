import type { INestApplication } from '@nestjs/common';
import { FulfillmentStage, OrderStatus, SystemRole } from '@storeapp/shared';
import type request from 'supertest';
import { DataSource } from 'typeorm';
import {
  type BookingDto,
  type OrderFulfillmentDto,
  type StageQueueDto,
  type TaskDto,
} from '../../src/modules/fulfillment/dto/fulfillment.dto';
import { CourierBookingService } from '../../src/modules/shipments/services/courier-booking.service';
import { createStaff, signIn, type StaffFixture, type StaffSession } from './staff';

export const PARCEL = { weightGrams: 800, lengthCm: 30, widthCm: 20, heightCm: 10 };

export const dataOf = <T>(res: request.Response): T => (res.body as { data: T }).data;
export const codeOf = (res: request.Response): string =>
  (res.body as { error: { code: string } }).error.code;

export interface Worker extends StaffFixture {
  session: StaffSession;
}

/** Somebody of each role, and the steps they take. No worker runs: `runBooking` is its job. */
export class Warehouse {
  picker!: Worker;
  verifier!: Worker;
  packer!: Worker;

  private constructor(private readonly app: INestApplication) {}

  static async open(app: INestApplication): Promise<Warehouse> {
    const warehouse = new Warehouse(app);
    warehouse.picker = await warehouse.hire(SystemRole.PICKER);
    warehouse.verifier = await warehouse.hire(SystemRole.VERIFIER);
    warehouse.packer = await warehouse.hire(SystemRole.PACKER);
    return warehouse;
  }

  async hire(...roles: string[]): Promise<Worker> {
    const staff = await createStaff(this.app.get(DataSource), { roles });
    return { ...staff, session: await signIn(this.app, staff.email) };
  }

  /** The id of the order's task that has not ended. */
  async taskId(orderId: string): Promise<string> {
    const [row] = (await this.app.get(DataSource).query(
      `SELECT id FROM fulfillment_tasks
        WHERE order_id = $1 AND status IN ('WAITING', 'CLAIMED', 'BLOCKED')`,
      [orderId],
    )) as { id: string }[];
    if (!row) throw new Error('The order has no active task');
    return row.id;
  }

  async queue(who: Worker, stage: 'pick' | 'verify' | 'pack'): Promise<StageQueueDto> {
    return dataOf(await who.session.get(`/admin/fulfillment/queues/${stage}`).expect(200));
  }

  async claim(who: Worker, orderId: string): Promise<TaskDto> {
    const id = await this.taskId(orderId);
    return dataOf(await who.session.post(`/admin/fulfillment/tasks/${id}/claim`).expect(200));
  }

  /** Ticks every unit of every line. */
  async tick(who: Worker, task: TaskDto): Promise<void> {
    for (const line of task.lines) {
      await who.session
        .patch(`/admin/fulfillment/tasks/${task.id}/items/${line.itemId}`, {
          quantityChecked: line.quantityExpected,
        })
        .expect(200);
    }
  }

  /** Claims, ticks and completes. */
  async check(who: Worker, orderId: string): Promise<void> {
    const task = await this.claim(who, orderId);
    await this.tick(who, task);
    await who.session.post(`/admin/fulfillment/tasks/${task.id}/complete`).expect(200);
  }

  async pack(who: Worker, orderId: string, packages = [PARCEL]): Promise<BookingDto> {
    const id = await this.taskId(orderId);
    return dataOf(
      await who.session.post(`/admin/fulfillment/tasks/${id}/packages`, { packages }).expect(202),
    );
  }

  /** What the worker does with a shipment: books it and fetches its label. */
  async runBooking(orderId: string): Promise<void> {
    const booking = this.app.get(CourierBookingService);
    const db = this.app.get(DataSource);
    const current = async () =>
      (
        (await db.query(
          `SELECT id, status, label_revision FROM shipments
            WHERE order_id = $1 AND status <> 'CANCELLED' ORDER BY created_at DESC LIMIT 1`,
          [orderId],
        )) as { id: string; status: string; label_revision: number }[]
      )[0]!;
    await booking.book((await current()).id);
    const { id, status, label_revision } = await current();
    if (status === 'BOOKED') await booking.fetchLabel(id, label_revision);
  }

  async ready(who: Worker, orderId: string): Promise<void> {
    const id = await this.taskId(orderId);
    await who.session.post(`/admin/fulfillment/tasks/${id}/ready`).expect(200);
  }

  /** Takes a confirmed order to a status of the warehouse. PACKING is booked, with its label. */
  async advance(orderId: string, status: OrderStatus): Promise<void> {
    if (status === OrderStatus.CONFIRMED) return;
    if (status === OrderStatus.PICKING) {
      await this.claim(this.picker, orderId);
      return;
    }
    await this.check(this.picker, orderId);
    if (status === OrderStatus.PICKED) return;
    if (status === OrderStatus.VERIFYING) {
      await this.claim(this.verifier, orderId);
      return;
    }
    await this.check(this.verifier, orderId);
    if (status === OrderStatus.VERIFIED) return;
    await this.claim(this.packer, orderId);
    await this.pack(this.packer, orderId);
    await this.runBooking(orderId);
    if (status === OrderStatus.PACKING) return;
    await this.ready(this.packer, orderId);
  }
}

export async function fulfillmentOf(
  admin: StaffSession,
  orderId: string,
): Promise<OrderFulfillmentDto> {
  return dataOf(await admin.get(`/admin/orders/${orderId}/fulfillment`).expect(200));
}

/** Stage and status of every task, the oldest first: `PICK DONE`. */
export async function tasksOf(admin: StaffSession, orderId: string): Promise<string[]> {
  const { tasks } = await fulfillmentOf(admin, orderId);
  return tasks.map((task) => `${task.stage satisfies FulfillmentStage} ${task.status}`);
}
