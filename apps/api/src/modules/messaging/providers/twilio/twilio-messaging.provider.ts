import { type MessageStatus } from '@storeapp/shared';
import { type AppConfig } from '../../../../core/config/app-config.service';
import {
  type DeliveryReport,
  MessageRejectedError,
  type MessagingCapabilities,
  type MessagingProvider,
  type MessagingSendResult,
  type OutgoingMessage,
  type StatusCallback,
} from '../messaging-provider.interface';
import { isValidTwilioSignature } from './twilio-signature';

const API = 'https://api.twilio.com/2010-04-01';
const TIMEOUT_MS = 10_000;
const CALLBACK_PATH = '/api/v1/webhooks/twilio/status';
/** Too many requests: accepted later, unlike other 4xx answers. */
const RETRY_LATER = 429;
/** "Invalid 'To' Phone Number": WhatsApp cannot reach it either. */
const INVALID_NUMBER = '21211';

/** Twilio's message statuses. Those missing here are steps on the way ("queued", "sending"). */
const STATUS: Record<string, Exclude<MessageStatus, 'QUEUED'>> = {
  sent: 'SENT',
  delivered: 'DELIVERED',
  read: 'DELIVERED',
  undelivered: 'UNDELIVERED',
  failed: 'FAILED',
  canceled: 'FAILED',
};

/**
 * Twilio Programmable Messaging for SMS and WhatsApp (docs/07-integrations.md §3): one
 * account, one API, one kind of delivery report.
 * https://www.twilio.com/docs/messaging/api/message-resource
 */
export class TwilioMessagingProvider implements MessagingProvider {
  readonly name = 'twilio';
  readonly capabilities: MessagingCapabilities;
  private readonly accountSid: string | undefined;
  private readonly authToken: string | undefined;
  private readonly smsSender: Record<string, string> | null;
  private readonly whatsappFrom: string | undefined;
  /** Undefined while the site has no public https address. */
  private readonly callbackUrl: string | undefined;

  constructor(
    config: AppConfig,
    private readonly http: typeof fetch = fetch,
  ) {
    this.accountSid = config.get('TWILIO_ACCOUNT_SID');
    this.authToken = config.get('TWILIO_AUTH_TOKEN');
    const from = config.get('TWILIO_SMS_FROM');
    const service = config.get('TWILIO_MESSAGING_SERVICE_SID');
    this.smsSender =
      from || service
        ? { ...(from && { From: from }), ...(service && { MessagingServiceSid: service }) }
        : null;
    this.whatsappFrom = config.get('TWILIO_WHATSAPP_FROM');
    const site = config.get('WEB_BASE_URL').replace(/\/+$/, '');
    this.callbackUrl =
      config.get('TWILIO_STATUS_CALLBACK_URL') ??
      (site.startsWith('https://') ? `${site}${CALLBACK_PATH}` : undefined);

    const signedIn = Boolean(this.accountSid && this.authToken);
    this.capabilities = {
      sms: signedIn && this.smsSender !== null,
      whatsapp: signedIn && Boolean(this.whatsappFrom),
      deliveryReports: signedIn && Boolean(this.callbackUrl),
    };
  }

  async send(message: OutgoingMessage): Promise<MessagingSendResult> {
    const form = new URLSearchParams(
      message.channel === 'SMS' ? this.smsFields(message) : this.whatsappFields(message),
    );
    if (message.validForSeconds && message.channel === 'SMS') {
      form.set('ValidityPeriod', String(message.validForSeconds));
    }
    if (this.callbackUrl) {
      form.set('StatusCallback', `${this.callbackUrl}?messageId=${message.messageId}`);
    }

    const response = await this.http(`${API}/Accounts/${this.accountSid}/Messages.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64')}`,
      },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = (await response.json().catch(() => ({}))) as { sid?: string; code?: number };
    if (response.ok && answer.sid) return { providerMessageId: answer.sid };

    // Twilio's error text can quote the number, so only its code is kept.
    const code = String(answer.code ?? response.status);
    const summary = `Twilio refused the message (${code})`;
    const permanent =
      response.status >= 400 && response.status < 500 && response.status !== RETRY_LATER;
    if (permanent) throw new MessageRejectedError(code, summary, code === INVALID_NUMBER);
    throw new Error(summary);
  }

  parseStatusCallback({ query, headers, body }: StatusCallback): DeliveryReport | null {
    const signature = headers['x-twilio-signature'];
    if (!this.authToken || !this.callbackUrl || typeof signature !== 'string') return null;
    // The URL as we gave it to Twilio: behind proxies the request shows another host.
    const url = query ? `${this.callbackUrl}?${query}` : this.callbackUrl;
    if (!isValidTwilioSignature(signature, this.authToken, url, body)) return null;

    const { MessageSid: sid, MessageStatus: status, ErrorCode: errorCode } = body;
    if (typeof sid !== 'string' || typeof status !== 'string') return null;
    return {
      eventId: `${sid}:${status}`,
      messageId: new URLSearchParams(query).get('messageId'),
      providerMessageId: sid,
      status: STATUS[status] ?? null,
      errorCode: typeof errorCode === 'string' ? errorCode : null,
    };
  }

  private smsFields({ to, body }: OutgoingMessage): Record<string, string> {
    if (!this.capabilities.sms) throw notConfigured('SMS');
    return { ...this.smsSender, To: to, Body: body };
  }

  /** WhatsApp only takes approved templates for messages the customer did not ask for first. */
  private whatsappFields(message: OutgoingMessage): Record<string, string> {
    if (!this.capabilities.whatsapp) throw notConfigured('WhatsApp');
    if (!message.templateRef) {
      throw new MessageRejectedError('NO_TEMPLATE_REF', 'The WhatsApp template has no Twilio id');
    }
    const variables = Object.fromEntries(
      message.templateVariables.map((value, i) => [String(i + 1), value]),
    );
    return {
      From: `whatsapp:${this.whatsappFrom}`,
      To: `whatsapp:${message.to}`,
      ContentSid: message.templateRef,
      ContentVariables: JSON.stringify(variables),
    };
  }
}

function notConfigured(what: string): MessageRejectedError {
  return new MessageRejectedError('NOT_CONFIGURED', `${what} is not configured`);
}
