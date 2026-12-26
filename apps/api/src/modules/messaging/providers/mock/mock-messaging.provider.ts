import { randomUUID } from 'node:crypto';
import {
  type DeliveryReport,
  type MessagingProvider,
  type MessagingSendResult,
  type OutgoingMessage,
} from '../messaging-provider.interface';

const MAX_KEPT = 100;

/**
 * Keeps sent messages in memory, for tests. `failWith` makes the next sends on a channel
 * fail, to simulate an outage or a refused number. Never used in production.
 */
export class MockMessagingProvider implements MessagingProvider {
  readonly name = 'mock';
  readonly capabilities = { sms: true, whatsapp: true, deliveryReports: true };
  private readonly sent: (OutgoingMessage & MessagingSendResult)[] = [];
  private readonly failures: Partial<Record<OutgoingMessage['channel'], Error>> = {};

  send(message: OutgoingMessage): Promise<MessagingSendResult> {
    const failure = this.failures[message.channel];
    if (failure) return Promise.reject(failure);
    const providerMessageId = `mock-${randomUUID()}`;
    this.sent.push({ ...message, providerMessageId });
    if (this.sent.length > MAX_KEPT) this.sent.shift();
    return Promise.resolve({ providerMessageId });
  }

  parseStatusCallback(): DeliveryReport | null {
    return null;
  }

  /** Every send on `channel` fails with this until it is set to null. */
  failWith(channel: OutgoingMessage['channel'], error: Error | null): void {
    if (error) this.failures[channel] = error;
    else delete this.failures[channel];
  }

  /** Newest last. */
  outbox(to?: string): readonly (OutgoingMessage & MessagingSendResult)[] {
    return to ? this.sent.filter((m) => m.to === to) : this.sent;
  }
}
