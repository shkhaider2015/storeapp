import { type MessageStatus } from '@storeapp/shared';

export interface OutgoingMessage {
  /** Our `message_logs.id`; delivery reports carry it back. */
  messageId: string;
  channel: 'SMS' | 'WHATSAPP';
  /** E.164. */
  to: string;
  /** The rendered text. WhatsApp providers may send their approved template instead. */
  body: string;
  /** The provider's id of the approved WhatsApp template. */
  templateRef: string | null;
  /** Values of that template, in order. */
  templateVariables: string[];
  /** Give up on delivery after this. */
  validForSeconds?: number;
}

export interface MessagingSendResult {
  providerMessageId: string;
}

export interface MessagingCapabilities {
  sms: boolean;
  whatsapp: boolean;
  /**
   * The provider tells us whether a message arrived. Without this, silence means nothing
   * and an SMS that was accepted counts as good.
   */
  deliveryReports: boolean;
}

export interface StatusCallback {
  /** Raw query string of the request, without `?`. */
  query: string;
  headers: Record<string, string | string[] | undefined>;
  body: Record<string, unknown>;
}

export interface DeliveryReport {
  /** The same for every repeat of one report. */
  eventId: string;
  messageId: string | null;
  providerMessageId: string;
  /** Null for steps we don't track, e.g. "sending". */
  status: Exclude<MessageStatus, 'QUEUED'> | null;
  errorCode: string | null;
}

/** The provider will never deliver this message, so there is no point in trying again. */
export class MessageRejectedError extends Error {
  constructor(
    readonly code: string,
    message: string,
    /** The number itself is wrong: no other channel would reach it either. */
    readonly invalidRecipient = false,
  ) {
    super(message);
    this.name = 'MessageRejectedError';
  }
}

/**
 * SMS and WhatsApp behind one interface (CLAUDE.md rule 18). The module picks the
 * implementation by MESSAGING_PROVIDER; business code only looks at `capabilities`.
 */
export interface MessagingProvider {
  readonly name: string;
  readonly capabilities: MessagingCapabilities;
  /** Throws MessageRejectedError for permanent failures; anything else is retried. */
  send(message: OutgoingMessage): Promise<MessagingSendResult>;
  /** Null when the request is not authentic, or the provider sends no reports. */
  parseStatusCallback(callback: StatusCallback): DeliveryReport | null;
}

export const MESSAGING_PROVIDER = Symbol('MESSAGING_PROVIDER');
