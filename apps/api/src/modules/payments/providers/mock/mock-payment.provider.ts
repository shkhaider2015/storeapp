import type Redis from 'ioredis';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { IncomingHttpHeaders } from 'node:http';
import { type AppConfig } from '../../../../core/config/app-config.service';
import {
  type CreatedPayment,
  type CreatePaymentRequest,
  type GatewayEvent,
  type GatewayRefund,
  type GatewayResult,
  type GatewayStatus,
  type PaymentProvider,
  type RefundRequest,
} from '../payment-provider.interface';

export const MOCK_SIGNATURE_HEADER = 'x-mock-signature';
const TTL_SECONDS = 24 * 3600;

export interface MockSession extends CreatePaymentRequest {
  status: GatewayStatus;
}

const FAILURES: Partial<Record<GatewayStatus, { failureCode: string; failureMessage: string }>> = {
  FAILED: { failureCode: 'card_declined', failureMessage: 'The card was declined' },
  CANCELLED: { failureCode: 'customer_cancelled', failureMessage: 'Cancelled on the payment page' },
};

/**
 * A pretend gateway for development and tests: it has a payment page
 * (MockGatewayController), signed webhooks and a verify call. Its "bank" is Redis, so the
 * api and the worker see the same payments. Not allowed in production.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'MOCK';
  readonly configured = true;
  readonly capabilities = {
    hostedPage: true,
    embeddedFields: false,
    webhooks: true,
    partialRefunds: true,
    paymentLinks: false,
  };
  /** Tests set it to see what happens while the gateway is down. */
  unreachable = false;
  private readonly key: Buffer;

  constructor(
    private readonly redis: Redis,
    private readonly config: AppConfig,
  ) {
    this.key = createHmac('sha256', config.get('JWT_ACCESS_SECRET')).update('mock-pay').digest();
  }

  async createPayment(request: CreatePaymentRequest): Promise<CreatedPayment> {
    this.assertReachable();
    const providerPaymentId = `mock_${randomUUID()}`;
    await this.write(providerPaymentId, { ...request, status: 'PENDING' });
    return {
      providerPaymentId,
      redirectUrl: `${this.config.get('WEB_BASE_URL')}/api/v1/mock-gateway/${providerPaymentId}`,
    };
  }

  async verifyPayment(providerPaymentId: string): Promise<GatewayResult> {
    this.assertReachable();
    const session = await this.session(providerPaymentId);
    if (!session) throw new Error('Unknown payment');
    const { status, amount, currency } = session;
    return { status, amount, currency, ...FAILURES[status] };
  }

  parseWebhook(headers: IncomingHttpHeaders, rawBody: Buffer): GatewayEvent | null {
    const given = headers[MOCK_SIGNATURE_HEADER];
    const expected = this.sign(rawBody);
    if (typeof given !== 'string' || given.length !== expected.length) return null;
    if (!timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return null;
    return JSON.parse(rawBody.toString('utf8')) as GatewayEvent;
  }

  async refund({ idempotencyKey }: RefundRequest): Promise<GatewayRefund> {
    this.assertReachable();
    return Promise.resolve({ refundId: `mockrefund_${idempotencyKey}`, status: 'COMPLETED' });
  }

  async getRefundStatus(refundId: string): Promise<GatewayRefund> {
    this.assertReachable();
    return Promise.resolve({ refundId, status: 'COMPLETED' });
  }

  // --- The gateway's side ---

  async session(providerPaymentId: string): Promise<MockSession | null> {
    const raw = await this.redis.get(sessionKey(providerPaymentId));
    return raw ? (JSON.parse(raw) as MockSession) : null;
  }

  /** What the customer did on the payment page. `amount`: paid something else than asked. */
  async finish(
    providerPaymentId: string,
    status: GatewayStatus,
    amount?: number,
  ): Promise<MockSession | null> {
    const session = await this.session(providerPaymentId);
    if (!session) return null;
    // A paid payment stays paid, as at a real gateway.
    if (session.status === 'SUCCEEDED') return session;
    const next = { ...session, status, amount: amount ?? session.amount };
    await this.write(providerPaymentId, next);
    return next;
  }

  /** The webhook the gateway would send now. */
  webhook(
    providerPaymentId: string,
    status: GatewayStatus,
    eventId: string = randomUUID(),
  ): { body: string; signature: string } {
    const event: GatewayEvent = { eventId, providerPaymentId, status };
    const body = JSON.stringify(event);
    return { body, signature: this.sign(Buffer.from(body)) };
  }

  private sign(body: Buffer): string {
    return createHmac('sha256', this.key).update(body).digest('hex');
  }

  private async write(id: string, session: MockSession): Promise<void> {
    await this.redis.set(sessionKey(id), JSON.stringify(session), 'EX', TTL_SECONDS);
  }

  private assertReachable(): void {
    if (this.unreachable) throw new Error('The mock gateway is down');
  }
}

const sessionKey = (id: string) => `mock-gateway:${id}`;
