import { getQueueToken } from '@nestjs/bullmq';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { ErrorCode, SystemRole } from '@storeapp/shared';
import type { Queue } from 'bullmq';
import type Redis from 'ioredis';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { DEFAULT_MESSAGE_TEMPLATES } from '../src/database/seeds/message-templates.seed';
import { QueueName } from '../src/core/queues/queue-names';
import { REDIS } from '../src/core/redis/redis.module';
import {
  EMAIL_PROVIDER,
  type EmailProvider,
} from '../src/modules/email/providers/email-provider.interface';
import { type MockEmailProvider } from '../src/modules/email/providers/mock/mock-email.provider';
import {
  MESSAGING_PROVIDER,
  MessageRejectedError,
} from '../src/modules/messaging/providers/messaging-provider.interface';
import { type MockMessagingProvider } from '../src/modules/messaging/providers/mock/mock-messaging.provider';
import { twilioSignature } from '../src/modules/messaging/providers/twilio/twilio-signature';
import { WorkerModule } from '../src/worker.module';
import { createTestApp } from './support/create-test-app';
import { CUSTOMER_PASSWORD, uniquePhone } from './support/customers';
import { API, auditEntries, createStaff, signIn, uniqueEmail } from './support/staff';

const SITE = 'https://shop.e2e.test';
const AUTH_TOKEN = 'e2e-twilio-auth-token';

interface LogRow {
  id: string;
  channel: string;
  status: string;
  provider_message_id: string | null;
  error_code: string | null;
  fallback_of_id: string | null;
  body_preview: string | null;
}

/** The api takes Twilio's webhooks; the worker next to it sends with the mock provider. */
describe('Customer messages (e2e)', () => {
  let app: NestExpressApplication;
  let worker: INestApplication;
  let db: DataSource;
  let sms: MockMessagingProvider;
  let email: MockEmailProvider;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    app = await createTestApp({
      MESSAGING_PROVIDER: 'twilio',
      TWILIO_ACCOUNT_SID: `AC${'0'.repeat(32)}`,
      TWILIO_AUTH_TOKEN: AUTH_TOKEN,
      TWILIO_SMS_FROM: 'E2E',
      WEB_BASE_URL: SITE,
    });
    http = request(app.getHttpServer());
    db = app.get<DataSource>(getDataSourceToken());
    for (const name of [QueueName.EMAIL, QueueName.MESSAGING]) {
      await app.get<Queue>(getQueueToken(name)).obliterate({ force: true });
    }
    const moduleRef = await Test.createTestingModule({ imports: [WorkerModule] }).compile();
    worker = moduleRef.createNestApplication({ bufferLogs: true });
    await worker.init();
    sms = worker.get<MockMessagingProvider>(MESSAGING_PROVIDER);
    email = worker.get<EmailProvider>(EMAIL_PROVIDER) as MockEmailProvider;
  });
  afterAll(async () => {
    await worker.close();
    await app.close();
  });
  beforeEach(async () => {
    const redis = app.get<Redis>(REDIS);
    const keys = await redis.keys('contact:*');
    if (keys.length) await redis.del(keys);
    sms.failWith('SMS', null);
    sms.failWith('WHATSAPP', null);
  });

  const logs = (to: string) =>
    db.query(`SELECT * FROM message_logs WHERE recipient = $1 ORDER BY id`, [to]) as Promise<
      LogRow[]
    >;
  async function until<T>(read: () => Promise<T>, done: (value: T) => boolean): Promise<T> {
    const deadline = Date.now() + 10_000;
    for (;;) {
      const value = await read();
      if (done(value)) return value;
      if (Date.now() > deadline) throw new Error(`Timed out at ${JSON.stringify(value)}`);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  const requestCode = (phone: string, locale = 'en') =>
    http.post(`${API}/auth/customer/otp/request`).send({ phone, locale }).expect(202);
  const verify = (phone: string, code: string) =>
    http.post(`${API}/auth/customer/otp/verify`).send({ phone, code, locale: 'en' });
  const codeIn = (body: string) => /\d{6}/.exec(body)![0];
  const report = (log: LogRow, fields: Record<string, string>, signature?: string) => {
    const query = `messageId=${log.id}`;
    const body = { MessageSid: log.provider_message_id!, ...fields };
    const url = `${SITE}${API}/webhooks/twilio/status?${query}`;
    return http
      .post(`${API}/webhooks/twilio/status?${query}`)
      .type('form')
      .set('X-Twilio-Signature', signature ?? twilioSignature(AUTH_TOKEN, url, body))
      .send(body);
  };

  it('texts a code in the customer\u2019s language that signs them in', async () => {
    const phone = uniquePhone();
    await requestCode(phone, 'ur');
    const [log] = await until(
      () => logs(phone),
      ([row]) => row?.status === 'SENT',
    );
    const [message] = sms.outbox(phone);
    expect(message!.body).toContain('اسٹور ایپ');
    const code = codeIn(message!.body);
    expect(log!.body_preview).not.toContain(code);
    await verify(phone, code).expect(200);
    // The code was used, so no WhatsApp copy will follow.
    const queue = app.get<Queue>(getQueueToken(QueueName.MESSAGING));
    expect(await queue.getJob(`check-${log!.id}`)).toBeUndefined();
  });

  it('falls back to WhatsApp when the SMS fails, with the same code', async () => {
    const phone = uniquePhone();
    sms.failWith('SMS', new MessageRejectedError('30007', 'Filtered by the carrier'));
    await requestCode(phone);
    const [failed, fallback] = await until(
      () => logs(phone),
      (rows) => rows[1]?.status === 'SENT',
    );
    expect(failed).toMatchObject({ channel: 'SMS', status: 'FAILED', error_code: '30007' });
    expect(fallback).toMatchObject({ channel: 'WHATSAPP', fallback_of_id: failed!.id });
    const [message] = sms.outbox(phone);
    expect(message!.channel).toBe('WHATSAPP');
    await verify(phone, message!.templateVariables[0]!).expect(200);
  });

  it('does not try WhatsApp for a number that does not exist', async () => {
    const phone = uniquePhone();
    sms.failWith('SMS', new MessageRejectedError('21211', 'Invalid number', true));
    await requestCode(phone);
    await until(
      () => logs(phone),
      ([row]) => row?.status === 'FAILED',
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await logs(phone)).toHaveLength(1);
  });

  it('falls back at once when Twilio reports the SMS as undelivered, once', async () => {
    const phone = uniquePhone();
    await requestCode(phone);
    const queue = app.get<Queue>(getQueueToken(QueueName.MESSAGING));
    const [log] = await until(
      () => logs(phone),
      ([row]) => row?.status === 'SENT',
    );
    await until(
      () => queue.getJob(`check-${log!.id}`),
      (job) => Boolean(job),
    );
    const fields = { MessageStatus: 'undelivered', ErrorCode: '30003' };
    await report(log!, fields).expect(200);
    await report(log!, fields).expect(200); // Twilio repeats itself
    const rows = await until(
      () => logs(phone),
      (all) => all[1]?.status === 'SENT',
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ status: 'UNDELIVERED', error_code: '30003' });
    const events = await db.query(`SELECT source, status FROM webhook_events WHERE event_id = $1`, [
      `${log!.provider_message_id}:undelivered`,
    ]);
    expect(events).toEqual([{ source: 'TWILIO', status: 'PROCESSED' }]);
  });

  it('takes delivery reports in any order', async () => {
    const phone = uniquePhone();
    await requestCode(phone);
    const [log] = await until(
      () => logs(phone),
      ([row]) => row?.status === 'SENT',
    );
    await report(log!, { MessageStatus: 'delivered' }).expect(200);
    await report(log!, { MessageStatus: 'sent' }).expect(200);
    expect((await logs(phone))[0]!.status).toBe('DELIVERED');
    const history = await db.query(
      `SELECT to_status FROM status_history WHERE entity_id = $1 ORDER BY id`,
      [log!.id],
    );
    expect(history).toEqual([{ to_status: 'SENT' }, { to_status: 'DELIVERED' }]);
  });

  it('refuses reports with a bad signature', async () => {
    const phone = uniquePhone();
    await requestCode(phone);
    const [log] = await until(
      () => logs(phone),
      ([row]) => row?.status === 'SENT',
    );
    const res = await report(log!, { MessageStatus: 'failed' }, 'forged').expect(403);
    expect(res.body.error.code).toBe(ErrorCode.WEBHOOK_SIGNATURE_INVALID);
    expect((await logs(phone))[0]!.status).toBe('SENT');
  });

  it('emails a link and logs the email without it', async () => {
    const to = uniqueEmail('customer');
    await http
      .post(`${API}/auth/customer/register/email`)
      .send({ fullName: 'Ali <b>', email: to, password: CUSTOMER_PASSWORD, locale: 'en' })
      .expect(202);
    const [log] = await until(
      () => logs(to),
      ([row]) => row?.status === 'SENT',
    );
    const sent = email.lastTo(to)!;
    expect(sent.subject).toBe('Confirm your email for Storeapp');
    expect(sent.html).toContain('Ali &lt;b&gt;');
    const [, token] = /\/en\/verify-email#token=([\w-]+)/.exec(sent.text)!;
    expect(log!.body_preview).not.toContain(token);
  });

  describe('templates', () => {
    interface Template {
      id: string;
      event: string;
      channel: string;
      locale: string;
      subject: string | null;
      body: string;
      version: number;
      isActive: boolean;
    }
    const edit = ({ subject, body, isActive, version }: Template, changes: object = {}) => ({
      subject,
      body,
      isActive,
      version,
      ...changes,
    });

    it('are for SUPER_ADMIN only', async () => {
      const admin = await createStaff(db, { roles: [SystemRole.ADMIN] });
      await (await signIn(app, admin.email)).get('/admin/message-templates').expect(403);
      await http.get(`${API}/admin/message-templates`).expect(401);
    });

    it('are checked, versioned, audited and used for the next message', async () => {
      const user = await createStaff(db, { roles: [SystemRole.SUPER_ADMIN] });
      const session = await signIn(app, user.email);
      const all = (await session.get('/admin/message-templates').expect(200)).body
        .data as Template[];
      // Every seeded template, in both languages.
      expect(all).toHaveLength(DEFAULT_MESSAGE_TEMPLATES.length * 2);
      const pick = (channel: string) =>
        all.find((t) => t.event === 'OTP' && t.channel === channel && t.locale === 'en')!;
      const template = pick('SMS');
      const path = `/admin/message-templates/${template.id}`;

      const invalid = await session.put(path, edit(template, { body: 'Hi {{name}}' })).expect(400);
      expect(invalid.body.error.details[0]).toMatchObject({
        field: 'body',
        rules: ['placeholders'],
      });
      const off = await session.put(path, edit(template, { isActive: false })).expect(409);
      expect(off.body.error.code).toBe(ErrorCode.TEMPLATE_REQUIRED);

      const body = 'New text: {{code}}';
      const preview = await session.post(`${path}/preview`, { subject: null, body }).expect(200);
      expect(preview.body.data).toMatchObject({
        text: 'New text: 123456',
        sms: { encoding: 'GSM-7', segments: 1 },
      });
      await session.put(path, edit(template, { body })).expect(200);
      const stale = await session.put(path, edit(template)).expect(409);
      expect(stale.body.error.code).toBe(ErrorCode.VERSION_CONFLICT);
      expect(await auditEntries(db, 'message_template.update', template.id)).toHaveLength(1);

      const phone = uniquePhone();
      await requestCode(phone);
      await until(
        () => logs(phone),
        ([row]) => row?.status === 'SENT',
      );
      expect(sms.outbox(phone)[0]!.body).toMatch(/^New text: \d{6}$/);

      const restored = edit(template, { version: template.version + 1 });
      await session.put(path, restored).expect(200);
      const whatsapp = pick('WHATSAPP');
      const saved = await session
        .put(
          `/admin/message-templates/${whatsapp.id}`,
          edit(whatsapp, { providerTemplateRef: 'HX123', isActive: false }),
        )
        .expect(200);
      expect(saved.body.data).toMatchObject({ providerTemplateRef: 'HX123', isActive: false });
      await session
        .put(
          `/admin/message-templates/${whatsapp.id}`,
          edit(whatsapp, { version: whatsapp.version + 1 }),
        )
        .expect(200);
    });
  });
});
