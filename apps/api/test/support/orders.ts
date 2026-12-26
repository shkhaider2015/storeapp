import type { INestApplication } from '@nestjs/common';
import { type PaymentMethod } from '@storeapp/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { uuidv7 } from '../../src/core/database/uuid';
import {
  type CheckoutQuoteDto,
  type PlacedOrderDto,
} from '../../src/modules/checkout/dto/checkout.dto';
import { type CustomerOrderDto } from '../../src/modules/orders/dto/order.dto';
import { MockPaymentProvider } from '../../src/modules/payments/providers/mock/mock-payment.provider';
import { PAYMENT_PROVIDER } from '../../src/modules/payments/providers/payment-provider.interface';
import { lastMessage, uniquePhone } from './customers';
import { API } from './staff';

type Agent = ReturnType<typeof request.agent>;

export const mockGateway = (app: INestApplication): MockPaymentProvider =>
  app.get<MockPaymentProvider>(PAYMENT_PROVIDER);

export async function cityId(app: INestApplication, nameEn = 'Lahore'): Promise<string> {
  const res = await request(app.getHttpServer()).get(`${API}/store/cities`).expect(200);
  const cities = (res.body as { data: { id: string; nameEn: string }[] }).data;
  return cities.find((city) => city.nameEn === nameEn)!.id;
}

/**
 * Somebody with a browser at the checkout: a guest, or a customer when `agent` and `csrf`
 * come from a signed-in session.
 */
export class Shopper {
  token: string | null = null;
  city = '';

  constructor(
    readonly app: INestApplication,
    readonly phone: string = uniquePhone(),
    readonly agent: Agent = request.agent(app.getHttpServer()),
    private readonly csrf = '',
  ) {}

  post(path: string, body: object = {}) {
    return this.agent.post(`${API}${path}`).set('X-CSRF-Token', this.csrf).send(body);
  }

  get(path: string) {
    return this.agent.get(`${API}${path}`);
  }

  async add(variantId: string, quantity = 1): Promise<this> {
    await this.post('/store/cart/items', { variantId, quantity }).expect(200);
    return this;
  }

  async coupon(code: string): Promise<this> {
    await this.agent
      .put(`${API}/store/cart/coupon`)
      .set('X-CSRF-Token', this.csrf)
      .send({ code })
      .expect(200);
    return this;
  }

  /** Confirms the phone with the code that was sent to it. */
  async prove(): Promise<this> {
    await this.post('/store/checkout/otp', { phone: this.phone, locale: 'en' }).expect(202);
    const { code } = (await lastMessage(this.app, this.phone))!.values;
    const res = await this.post('/store/checkout/otp/verify', { phone: this.phone, code });
    this.token = (
      res.body as { data: { phoneVerificationToken: string } }
    ).data.phoneVerificationToken;
    return this;
  }

  async quote(choices: object = {}): Promise<CheckoutQuoteDto> {
    const res = await this.post('/store/checkout/quote', {
      cityId: await this.cityId(),
      phone: this.phone,
      phoneVerificationToken: this.token,
      ...choices,
    }).expect(200);
    return (res.body as { data: CheckoutQuoteDto }).data;
  }

  /** Sends the order with the total of a fresh quote. */
  async order(paymentMethod: PaymentMethod, overrides: object = {}, key: string = randomUUID()) {
    const { total } = await this.quote({ paymentMethod });
    return this.post('/store/checkout/orders', {
      fullName: 'Ayesha Khan',
      phone: this.phone,
      address: { cityId: await this.cityId(), addressLine1: 'House 12, Street 4, Gulberg III' },
      paymentMethod,
      locale: 'en',
      expectedTotal: total,
      phoneVerificationToken: this.token,
      ...overrides,
    }).set('Idempotency-Key', key);
  }

  async place(paymentMethod: PaymentMethod, overrides: object = {}): Promise<PlacedOrderDto> {
    const res = await this.order(paymentMethod, overrides);
    if (res.status !== 201) throw new Error(`Not placed: ${JSON.stringify(res.body)}`);
    return (res.body as { data: PlacedOrderDto }).data;
  }

  async view(orderNumber: string): Promise<CustomerOrderDto> {
    const res = await this.get(`/store/orders/${orderNumber}`).expect(200);
    return (res.body as { data: CustomerOrderDto }).data;
  }

  private async cityId(): Promise<string> {
    this.city ||= await cityId(this.app);
    return this.city;
  }
}

/** The gateway's id of the newest payment of an order. */
export async function providerPaymentId(db: DataSource, orderNumber: string): Promise<string> {
  const [row] = (await db.query(
    `SELECT p.provider_payment_id AS id FROM payments p JOIN orders o ON o.id = p.order_id
      WHERE o.order_number = $1 ORDER BY p.attempt_no DESC LIMIT 1`,
    [orderNumber],
  )) as { id: string }[];
  return row!.id;
}

export async function stockOf(db: DataSource, variantId: string): Promise<number> {
  const [row] = (await db.query(`SELECT stock FROM product_variants WHERE id = $1`, [
    variantId,
  ])) as { stock: number }[];
  return row!.stock;
}

/** Makes the payment window of an order end now. */
export async function endWindow(db: DataSource, orderNumber: string): Promise<string> {
  const [rows] = (await db.query(
    `UPDATE orders SET reservation_expires_at = now() - interval '1 second'
      WHERE order_number = $1 RETURNING id`,
    [orderNumber],
  )) as [{ id: string }[]];
  return rows[0]!.id;
}

/**
 * An order without items straight in the database, for tests of what refers to orders. Real
 * ones go through the checkout.
 */
export async function insertOrder(
  db: DataSource,
  order: {
    phone?: string;
    email?: string;
    customerId?: string;
    status?: string;
    paymentMethod?: PaymentMethod;
    city?: string;
    ip?: string;
    address?: string;
    name?: string;
  } = {},
): Promise<string> {
  const id = uuidv7();
  await db.query(
    `INSERT INTO orders (id, order_number, tracking_token, customer_id, locale, payment_method,
        status, payment_status, contact_name, contact_phone_e164, contact_email, ship_full_name,
        ship_phone_e164, ship_city_id, ship_city_name_en, ship_city_name_ur, ship_address_line1,
        currency, subtotal, total, placed_ip, version)
     SELECT $1::uuid, 'TEST-' || $1::text, 'test' || replace($1::text, '-', ''), $2::uuid, 'en', $3::text, $4::text,
            'COD_PENDING', $5::text, $6::text, $7::text, $5, $6, c.id, c.name_en, c.name_ur, $8::text, 'PKR', 100000,
            100000, $9::inet, 1
       FROM cities c WHERE c.name_en = $10 LIMIT 1`,
    [
      id,
      order.customerId ?? null,
      order.paymentMethod ?? 'COD',
      order.status ?? 'PENDING_CONFIRMATION',
      order.name ?? 'Ayesha Khan',
      order.phone ?? uniquePhone(),
      order.email ?? null,
      order.address ?? 'House 12, Street 4',
      order.ip ?? null,
      order.city ?? 'Lahore',
    ],
  );
  return id;
}
