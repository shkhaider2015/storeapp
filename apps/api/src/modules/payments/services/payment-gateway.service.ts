import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ErrorCode, PaymentOperation, redact, scrubText } from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { type Payment } from '../entities/payment.entity';
import { PaymentTransaction } from '../entities/payment-transaction.entity';
import {
  type CreatedPayment,
  type CreatePaymentRequest,
  type GatewayEvent,
  type GatewayResult,
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../providers/payment-provider.interface';

/**
 * Every call to the payment gateway goes through here: it is timed and written, redacted, to
 * `payment_transactions`. A failed call becomes PAYMENT_PROVIDER_FAILED.
 */
@Injectable()
export class PaymentGateway {
  private readonly logger = new Logger(PaymentGateway.name);

  constructor(
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  /** Paying online can be offered. */
  get available(): boolean {
    return this.provider.configured;
  }

  get name(): string {
    return this.provider.name;
  }

  create(payment: Payment, request: CreatePaymentRequest): Promise<CreatedPayment> {
    return this.call(payment, PaymentOperation.INITIATE, request, () =>
      this.provider.createPayment(request),
    );
  }

  /**
   * What the gateway says about an attempt now. Null for one it cannot know: no page was
   * opened, or it belongs to a gateway we no longer use.
   */
  async verify(payment: Payment): Promise<GatewayResult | null> {
    const { providerPaymentId, provider } = payment;
    if (!providerPaymentId || provider !== this.provider.name) return null;
    return this.call(payment, PaymentOperation.VERIFY, { providerPaymentId }, () =>
      this.provider.verifyPayment(providerPaymentId),
    );
  }

  async logWebhook(payment: Payment, event: GatewayEvent): Promise<void> {
    await this.log({
      paymentId: payment.id,
      orderId: payment.orderId,
      operation: PaymentOperation.WEBHOOK,
      direction: 'INBOUND',
      request: redact(event),
      providerEventId: event.eventId,
    });
  }

  private async call<T extends object>(
    payment: Payment,
    operation: PaymentOperation,
    request: object,
    work: () => Promise<T>,
  ): Promise<T> {
    const started = Date.now();
    const entry = {
      paymentId: payment.id,
      orderId: payment.orderId,
      operation,
      direction: 'OUTBOUND' as const,
      request: redact(request),
    };
    try {
      const response = await work();
      await this.log({ ...entry, response: redact(response), durationMs: Date.now() - started });
      return response;
    } catch (err) {
      const error = scrubText(err instanceof Error ? err.message : String(err)).slice(0, 500);
      await this.log({ ...entry, error, durationMs: Date.now() - started });
      if (err instanceof DomainError) throw err;
      this.logger.error({ err, paymentId: payment.id, operation }, 'Payment gateway call failed');
      throw new DomainError(
        ErrorCode.PAYMENT_PROVIDER_FAILED,
        'The payment service does not answer. Try again in a moment.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  /** On its own connection: what was said is kept even if the business change fails. */
  private async log(entry: Partial<PaymentTransaction>): Promise<void> {
    await this.dataSource.manager.insert(PaymentTransaction, {
      ...entry,
      provider: this.provider.name,
    } as object);
  }
}
