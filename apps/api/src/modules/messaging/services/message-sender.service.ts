import { Injectable, Logger } from '@nestjs/common';
import {
  fillTemplate,
  type Locale,
  MESSAGE_EVENTS,
  MessageChannel,
  type MessageEvent,
  MessageStatus,
} from '@storeapp/shared';
import { SettingsService } from '../../settings/settings.service';
import { type MessageLog } from '../entities/message-log.entity';
import { MessageRejectedError } from '../providers/messaging-provider.interface';
import { MessageLogService } from './message-log.service';
import { emailHtml, type MessageValues, redactedText } from './message-renderer';
import { MessageTemplatesService } from './message-templates.service';
import { type MessageJob } from './messaging.service';

/** Our own `message_logs.error_code` values; the others come from the provider. */
export const MessageErrorCode = {
  EXPIRED: 'EXPIRED',
  NO_TEMPLATE: 'NO_TEMPLATE',
  PROVIDER_ERROR: 'PROVIDER_ERROR',
} as const;

export interface RenderedMessage {
  subject: string;
  text: string;
  /** Emails only. */
  html: string;
  templateRef: string | null;
  templateVariables: string[];
}

export interface Transport {
  readonly name: string;
  send(log: MessageLog, message: RenderedMessage): Promise<{ providerMessageId: string | null }>;
}

export interface DeliveryResult {
  /** Null when there was nothing to do (the message is gone or already sent). */
  log: MessageLog | null;
  status: MessageStatus | null;
  /** Another channel could still reach the customer. */
  mayFallBack: boolean;
}

const DONE: DeliveryResult = { log: null, status: null, mayFallBack: false };

/**
 * Sends one logged message in the worker, whatever the channel: checks that it is still
 * wanted, renders the template and records the outcome. Safe to run again for one job.
 */
@Injectable()
export class MessageSender {
  private readonly logger = new Logger(MessageSender.name);

  constructor(
    private readonly logs: MessageLogService,
    private readonly templates: MessageTemplatesService,
    private readonly settings: SettingsService,
  ) {}

  /** Throws while a retry may help; the last attempt records the failure instead. */
  async deliver(
    { messageId, values }: MessageJob,
    transport: Transport,
    lastAttempt: boolean,
  ): Promise<DeliveryResult> {
    const log = await this.logs.find(messageId);
    if (!log || log.status !== MessageStatus.QUEUED) return DONE;
    const event = log.templateEvent as MessageEvent;
    const { validForSeconds } = MESSAGE_EVENTS[event];
    if (validForSeconds && Date.now() - log.createdAt.getTime() > validForSeconds * 1000) {
      return this.fail(log, MessageErrorCode.EXPIRED, 'It waited too long in the queue', false);
    }
    const rendered = await this.render(event, log.channel, log.locale, values);
    if (!rendered) {
      return this.fail(log, MessageErrorCode.NO_TEMPLATE, 'No active template', true);
    }

    await this.logs.recordAttempt(log.id, rendered.preview);
    let providerMessageId: string | null;
    try {
      ({ providerMessageId } = await transport.send(log, rendered));
    } catch (err) {
      const rejected = err instanceof MessageRejectedError;
      if (!rejected && !lastAttempt) throw err;
      const code = rejected ? err.code : MessageErrorCode.PROVIDER_ERROR;
      const message = rejected ? err.message : 'The provider could not be reached';
      if (!rejected) this.logger.error({ err, messageId }, 'Message could not be sent');
      const invalid = rejected && err.invalidRecipient;
      return this.fail(log, code, message, !invalid, transport.name);
    }
    const status = await this.logs.recordSent(log.id, transport.name, providerMessageId);
    this.logger.log(
      { messageId, event, channel: log.channel, provider: transport.name },
      'Message sent',
    );
    return { log, status, mayFallBack: true };
  }

  private async render(
    event: MessageEvent,
    channel: MessageChannel,
    locale: Locale,
    given: MessageValues,
  ): Promise<(RenderedMessage & { preview: string }) | null> {
    const template = await this.templates.findActive(event, channel, locale);
    if (!template) return null;
    const settings = await this.settings.get();
    const values = {
      ...given,
      brand: locale === 'ur' ? settings.brandNameUr : settings.brandNameEn,
    };
    const { subject, body } = template;
    return {
      // A line break in a name must not start a new header.
      subject: fillTemplate(subject ?? '', values).replace(/\s+/g, ' '),
      text: fillTemplate(body, values),
      html: channel === MessageChannel.EMAIL ? emailHtml(body, locale, values) : '',
      templateRef: template.providerTemplateRef,
      templateVariables: (MESSAGE_EVENTS[event].whatsappVariables ?? []).map(
        (name) => values[name] ?? '',
      ),
      preview: redactedText(body, values),
    };
  }

  private async fail(
    log: MessageLog,
    code: string,
    message: string,
    mayFallBack: boolean,
    provider?: string,
  ): Promise<DeliveryResult> {
    await this.logs.recordFailure(log.id, { code, message, provider });
    this.logger.warn({ messageId: log.id, channel: log.channel, code }, 'Message failed');
    return { log, status: MessageStatus.FAILED, mayFallBack };
  }
}
