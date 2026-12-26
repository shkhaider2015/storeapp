import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ErrorCode,
  fillTemplate,
  hasTemplateProblems,
  type Locale,
  MESSAGE_EVENTS,
  MessageChannel,
  type MessageEvent,
  type SmsSize,
  smsSize,
  templateBodyMax,
  templateProblems,
} from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { SettingsService } from '../../settings/settings.service';
import { MessageTemplate } from '../entities/message-template.entity';
import { emailHtml, type MessageValues } from './message-renderer';

export interface TemplateEdit {
  subject: string | null;
  body: string;
  providerTemplateRef: string | null;
  isActive: boolean;
  version: number;
}

export interface TemplatePreview {
  subject: string | null;
  text: string;
  /** Emails only. */
  html: string | null;
  /** SMS only: what the customer is sent, and what we pay for. */
  sms: SmsSize | null;
}

/** Example values for previews. */
const SAMPLE: Record<Locale, MessageValues> = {
  en: {
    name: 'Ayesha',
    code: '123456',
    link: 'https://example.com/link',
    minutes: '5',
    hours: '24',
  },
  ur: {
    name: 'عائشہ',
    code: '123456',
    link: 'https://example.com/link',
    minutes: '5',
    hours: '24',
  },
};

/** The texts of customer messages (SUPER_ADMIN, `templates.manage`). */
@Injectable()
export class MessageTemplatesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly settings: SettingsService,
  ) {}

  findActive(
    event: MessageEvent,
    channel: MessageChannel,
    locale: Locale,
  ): Promise<MessageTemplate | null> {
    return this.dataSource.manager.findOneBy(MessageTemplate, {
      event,
      channel,
      locale,
      isActive: true,
    });
  }

  list(): Promise<MessageTemplate[]> {
    return this.dataSource.manager.find(MessageTemplate, {
      order: { event: 'ASC', channel: 'ASC', locale: 'ASC' },
    });
  }

  async get(id: string): Promise<MessageTemplate> {
    const template = await this.dataSource.manager.findOneBy(MessageTemplate, { id });
    if (!template) throw DomainError.notFound('Template not found');
    return template;
  }

  async update(id: string, edit: TemplateEdit, staffId: string): Promise<MessageTemplate> {
    return this.tx.run(async ({ manager }) => {
      const template = await manager.findOne(MessageTemplate, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!template) throw DomainError.notFound('Template not found');
      if (template.version !== edit.version) {
        throw DomainError.conflict(
          ErrorCode.VERSION_CONFLICT,
          'The template was changed by someone else. Reload and try again.',
        );
      }
      this.assertValid(template, edit);
      // WhatsApp is only the second try, so it may be off.
      const needed =
        MESSAGE_EVENTS[template.event].essential && template.channel !== MessageChannel.WHATSAPP;
      if (needed && !edit.isActive) {
        throw new DomainError(
          ErrorCode.TEMPLATE_REQUIRED,
          'Customers cannot sign in without this message',
          HttpStatus.CONFLICT,
        );
      }
      const whatsapp = template.channel === MessageChannel.WHATSAPP;
      template.subject = template.channel === MessageChannel.EMAIL ? edit.subject : null;
      template.body = edit.body;
      template.providerTemplateRef = whatsapp ? edit.providerTemplateRef : null;
      template.isActive = edit.isActive;
      template.updatedBy = staffId;
      return manager.save(template);
    });
  }

  /** The unsaved text with example values. */
  async preview(
    id: string,
    edit: Pick<TemplateEdit, 'subject' | 'body'>,
  ): Promise<TemplatePreview> {
    const template = await this.get(id);
    this.assertValid(template, edit);
    const { locale, channel } = template;
    const settings = await this.settings.get();
    const values = {
      ...SAMPLE[locale],
      brand: locale === 'ur' ? settings.brandNameUr : settings.brandNameEn,
    };
    const text = fillTemplate(edit.body, values);
    const email = channel === MessageChannel.EMAIL;
    return {
      subject: email ? fillTemplate(edit.subject ?? '', values) : null,
      text,
      html: email ? emailHtml(edit.body, locale, values) : null,
      sms: channel === MessageChannel.SMS ? smsSize(text) : null,
    };
  }

  private assertValid(
    { event, channel }: MessageTemplate,
    { subject, body }: Pick<TemplateEdit, 'subject' | 'body'>,
  ): void {
    if (channel === MessageChannel.EMAIL && !subject) {
      throw DomainError.invalidField('subject', 'isNotEmpty', 'Emails need a subject');
    }
    if (body.length > templateBodyMax(channel)) {
      throw DomainError.invalidField('body', 'maxLength', 'The text is too long');
    }
    const problems = templateProblems(event, body, subject ?? '');
    if (hasTemplateProblems(problems)) {
      throw DomainError.invalidField(
        'body',
        'placeholders',
        [
          problems.unknown.length && `Unknown: ${problems.unknown.join(', ')}`,
          problems.missing.length && `Missing: ${problems.missing.join(', ')}`,
          problems.malformed && 'Unpaired {{ or }}',
        ]
          .filter(Boolean)
          .join('. '),
      );
    }
  }
}
