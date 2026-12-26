import type { INestApplication } from '@nestjs/common';
import { toPkMobile } from '@storeapp/shared/phone';
import request from 'supertest';
import { type MessageValues } from '../../src/modules/messaging/services/message-renderer';
import { API, cookiesOf, StaffSession, uniqueEmail } from './staff';

export const CUSTOMER_PASSWORD = 'customer-long-password';

let counter = 0;
const RUN = Date.now() % 100_000;
/** A Pakistani mobile number no other test uses. */
export function uniquePhone(): string {
  counter += 1;
  return `+9230${String(RUN).padStart(5, '0')}${String(counter).padStart(3, '0')}`;
}

/** The newest message queued for somebody (needs no worker running). */
export async function lastMessage(
  app: INestApplication,
  to: string,
): Promise<{ event: string; values: MessageValues } | null> {
  const res = await request(app.getHttpServer())
    .get(`${API}/test/messages/last`)
    .query({ to: to.includes('@') ? to.toLowerCase() : toPkMobile(to) });
  return res.status === 200
    ? (res.body as { data: { event: string; values: MessageValues } }).data
    : null;
}

export const tokenOf = (link: string | undefined) => link!.split('#token=')[1]!;

/** A browser with a customer session. */
export class CustomerSession extends StaffSession {
  override track(res: request.Response): request.Response {
    this.csrf = cookiesOf(res).sa_customer_csrf ?? this.csrf;
    return res;
  }

  get id(): string {
    return (this.login.body as { data: { customer: { id: string } } }).data.customer.id;
  }
}

export async function signInByPhone(
  app: INestApplication,
  phone = uniquePhone(),
): Promise<CustomerSession> {
  const agent = request.agent(app.getHttpServer());
  await agent.post(`${API}/auth/customer/otp/request`).send({ phone, locale: 'en' }).expect(202);
  const code = (await lastMessage(app, phone))!.values.code;
  const res = await agent
    .post(`${API}/auth/customer/otp/verify`)
    .send({ phone, code, locale: 'en' })
    .expect(200);
  return new CustomerSession(agent, cookiesOf(res).sa_customer_csrf!, res);
}

/** Registers by email and confirms the address. */
export async function registerByEmail(
  app: INestApplication,
  email = uniqueEmail('customer'),
  password = CUSTOMER_PASSWORD,
): Promise<CustomerSession> {
  const agent = request.agent(app.getHttpServer());
  await agent
    .post(`${API}/auth/customer/register/email`)
    .send({ fullName: 'Ayesha Khan', email, password, locale: 'en' })
    .expect(202);
  const token = tokenOf((await lastMessage(app, email))!.values.link);
  const res = await agent
    .post(`${API}/auth/customer/verify-email`)
    .send({ token, password })
    .expect(200);
  return new CustomerSession(agent, cookiesOf(res).sa_customer_csrf!, res);
}
