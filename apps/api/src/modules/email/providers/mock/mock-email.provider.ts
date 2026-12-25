import { randomUUID } from 'node:crypto';
import {
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from '../email-provider.interface';

const MAX_KEPT = 100;

/** Keeps sent emails in memory, for tests and offline development. Never used in production. */
export class MockEmailProvider implements EmailProvider {
  readonly name = 'mock';
  private readonly sent: (EmailMessage & { id: string })[] = [];

  send(message: EmailMessage): Promise<EmailSendResult> {
    const id = randomUUID();
    this.sent.push({ ...message, id });
    if (this.sent.length > MAX_KEPT) this.sent.shift();
    return Promise.resolve({ providerMessageId: id });
  }

  /** Newest last. */
  outbox(): readonly (EmailMessage & { id: string })[] {
    return this.sent;
  }

  lastTo(to: string): (EmailMessage & { id: string }) | undefined {
    return [...this.sent].reverse().find((m) => m.to === to);
  }

  clear(): void {
    this.sent.length = 0;
  }
}
