import type { INestApplication } from '@nestjs/common';
import { CourierCode, type OrderStatus, PaymentMethod } from '@storeapp/shared';
import type Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { REDIS } from '../../src/core/redis/redis.module';
import {
  COURIER_PROVIDERS,
  type CourierProviders,
} from '../../src/modules/couriers/providers/courier-provider.interface';
import { type MockCourierProvider } from '../../src/modules/couriers/providers/mock/mock-courier.provider';
import { CourierCoverageService } from '../../src/modules/couriers/services/courier-coverage.service';
import { type AdminOrderDto } from '../../src/modules/orders/dto/admin-order.dto';
import { mockGateway, providerPaymentId, Shopper } from './orders';
import { type StaffSession } from './staff';

export const mockCourier = (app: INestApplication): MockCourierProvider =>
  app.get<CourierProviders>(COURIER_PROVIDERS).get(CourierCode.MOCK) as MockCourierProvider;

export async function courierIdOf(
  db: DataSource,
  code: CourierCode = CourierCode.MOCK,
): Promise<string> {
  const [row] = (await db.query(`SELECT id FROM couriers WHERE code = $1`, [code])) as {
    id: string;
  }[];
  return row!.id;
}

/** What the nightly job does, without the worker: the mock courier's cities are on file. */
export async function syncMockCourier(app: INestApplication): Promise<string> {
  const id = await courierIdOf(app.get(DataSource));
  await app.get(CourierCoverageService).sync(id);
  return id;
}

export interface PlacedOrder {
  id: string;
  orderNumber: string;
  shopper: Shopper;
}

/** An order placed through the checkout; online ones are paid. */
export async function placeOrder(
  app: INestApplication,
  variantId: string,
  options: { quantity?: number; method?: PaymentMethod; coupon?: string } = {},
): Promise<PlacedOrder> {
  const { quantity = 2, method = PaymentMethod.COD } = options;
  const shopper = await new Shopper(app).add(variantId, quantity);
  if (options.coupon) await shopper.coupon(options.coupon);
  await shopper.prove();
  const { order } = await shopper.place(method);
  const db = app.get(DataSource);
  const [row] = (await db.query(`SELECT id FROM orders WHERE order_number = $1`, [
    order.orderNumber,
  ])) as { id: string }[];
  if (method === PaymentMethod.ONLINE) {
    await mockGateway(app).finish(await providerPaymentId(db, order.orderNumber), 'SUCCEEDED');
    const redis = app.get<Redis>(REDIS);
    await redis.del(`pay:check:${row!.id}`);
    await shopper.post(`/store/orders/${order.orderNumber}/payments/verify`).expect(200);
  }
  return { id: row!.id, orderNumber: order.orderNumber, shopper };
}

/**
 * Puts an order straight into a later status, for the rules of a status this phase cannot
 * reach through the API yet (picking, packing, the courier). A test fixture only: the app
 * moves orders through the state machine.
 */
export async function forceStatus(db: DataSource, id: string, status: OrderStatus): Promise<void> {
  await db.query(
    `UPDATE orders SET status = $2::text,
            held_from_status = CASE WHEN $2::text = 'ON_HOLD' THEN 'CONFIRMED' ELSE NULL END
      WHERE id = $1`,
    [id, status],
  );
}

export async function adminOrder(admin: StaffSession, id: string): Promise<AdminOrderDto> {
  const res = await admin.get(`/admin/orders/${id}`).expect(200);
  return (res.body as { data: AdminOrderDto }).data;
}
