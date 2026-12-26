import { InjectQueue } from '@nestjs/bullmq';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ActorType, ErrorCode, PaymentRules } from '@storeapp/shared';
import type { Queue } from 'bullmq';
import type { IncomingHttpHeaders } from 'node:http';
import { DomainError } from '../../../core/http/domain-error';
import { QueueName } from '../../../core/queues/queue-names';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import {
  type GatewayEvent,
  PAYMENT_PROVIDER,
  type PaymentProvider,
} from '../../payments/providers/payment-provider.interface';
import { PaymentAttemptsService } from '../../payments/services/payment-attempts.service';
import { PaymentGateway } from '../../payments/services/payment-gateway.service';
import { WebhookEventsService } from '../../webhooks/webhook-events.service';
import { isGatewayFailure, OrderPaymentsService } from './order-payments.service';

export const PaymentJob = {
  /** One event of the gateway. */
  WEBHOOK: 'webhook',
  /** Payments whose webhook never came. */
  VERIFY_PENDING: 'verify-pending',
} as const;

export interface PaymentWebhookJob {
  source: string;
  event: GatewayEvent;
}

const BATCH = 100;

/**
 * Events of the payment gateway. A webhook only says that something happened: what counts is
 * the gateway's answer when we ask it (docs/07-integrations.md §1).
 */
@Injectable()
export class PaymentWebhooksService {
  constructor(
    @Inject(PAYMENT_PROVIDER) private readonly provider: PaymentProvider,
    @InjectQueue(QueueName.PAYMENTS) private readonly queue: Queue,
    private readonly events: WebhookEventsService,
    private readonly tx: TransactionService,
    private readonly gateway: PaymentGateway,
    private readonly attempts: PaymentAttemptsService,
    private readonly payments: OrderPaymentsService,
  ) {}

  /** Checks the signature, records the event once and leaves the work to the worker. */
  async receive(provider: string, headers: IncomingHttpHeaders, rawBody: Buffer): Promise<void> {
    if (provider.toUpperCase() !== this.provider.name) {
      throw DomainError.notFound('Unknown payment provider');
    }
    const event = this.provider.parseWebhook(headers, rawBody);
    if (!event) {
      throw new DomainError(
        ErrorCode.WEBHOOK_SIGNATURE_INVALID,
        'The signature is not valid',
        HttpStatus.FORBIDDEN,
      );
    }
    const source = `PAYMENT:${this.provider.name}`;
    await this.tx.run(async ({ manager }) => {
      const isNew = await this.events.record(manager, {
        source,
        eventId: event.eventId,
        payload: event,
        status: 'RECEIVED',
      });
      if (!isNew) return;
      // Before the commit: without a job there is no record either, and the gateway sends the
      // event again. The delay lets the commit happen first.
      const job: PaymentWebhookJob = { source, event };
      await this.queue.add(PaymentJob.WEBHOOK, job, { attempts: 8, delay: 250 });
    });
  }

  /** In the worker. Throws when the gateway does not answer, so that the job runs again. */
  async process({ source, event }: PaymentWebhookJob): Promise<void> {
    const payment = await this.attempts.findByProviderId(
      this.provider.name,
      event.providerPaymentId,
    );
    if (payment) {
      await this.gateway.logWebhook(payment, event);
      await this.payments.verify(payment, { type: ActorType.WEBHOOK });
    }
    await this.tx.run(({ manager }) =>
      this.events.finish(
        manager,
        { source, eventId: event.eventId },
        payment ? 'PROCESSED' : 'IGNORED',
      ),
    );
  }

  /** Nothing helped; the pending-payments job is what is left. */
  async giveUp({ source, event }: PaymentWebhookJob): Promise<void> {
    await this.tx.run(({ manager }) =>
      this.events.finish(manager, { source, eventId: event.eventId }, 'FAILED', 'See the job'),
    );
  }

  /** The safety net: asks about payments that nobody told us about. Returns how many. */
  async verifyPending(): Promise<number> {
    const before = new Date(Date.now() - PaymentRules.VERIFY_AFTER_MINUTES * 60_000);
    const ids = await this.attempts.findStale(before, BATCH);
    for (const id of ids) {
      const payment = await this.attempts.find(id);
      if (!payment) continue;
      try {
        await this.payments.verify(payment, { type: ActorType.JOB });
      } catch (err) {
        // Logged with the call; one payment does not hold up the others.
        if (!isGatewayFailure(err)) throw err;
      }
    }
    return ids.length;
  }
}
