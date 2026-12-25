import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { AuditActorType, maskEmail, StaffUserStatus } from '@storeapp/shared';
import type { Job } from 'bullmq';
import { ClsService } from 'nestjs-cls';
import { AppConfig } from '../../../core/config/app-config.service';
import { type RequestContextStore, runWithActor } from '../../../core/context/request-context';
import { QueueName } from '../../../core/queues/queue-names';
import { renderStaffEmail, staffEmailLink, StaffEmailTemplate } from '../../../i18n/staff-emails';
import { SettingsService } from '../../settings/settings.service';
import { StaffService } from '../../staff/services/staff.service';
import { EMAIL_PROVIDER, type EmailProvider } from '../providers/email-provider.interface';
import { type StaffEmailJob } from '../services/email.service';

export type EmailJobResult =
  | { sent: true; providerMessageId: string | null }
  | { sent: false; reason: 'unknown_template' | 'no_recipient' | 'deactivated' };

/** Sends queued emails (worker only). Retried with backoff; the last failure goes to Sentry. */
@Processor(QueueName.EMAIL)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    @Inject(EMAIL_PROVIDER) private readonly provider: EmailProvider,
    private readonly staff: StaffService,
    private readonly settings: SettingsService,
    private readonly config: AppConfig,
    private readonly cls: ClsService<RequestContextStore>,
  ) {
    super();
  }

  async process(job: Job<StaffEmailJob>): Promise<EmailJobResult> {
    return runWithActor(this.cls, { type: AuditActorType.JOB }, async () => {
      try {
        return await this.sendStaffEmail(job.data);
      } catch (err) {
        if (job.attemptsMade + 1 >= (job.opts.attempts ?? 1)) Sentry.captureException(err);
        throw err;
      }
    });
  }

  async sendStaffEmail(data: StaffEmailJob): Promise<EmailJobResult> {
    if (!(Object.values(StaffEmailTemplate) as string[]).includes(data.template)) {
      this.logger.warn({ template: data.template }, 'Unknown email template');
      return { sent: false, reason: 'unknown_template' };
    }
    const contact = await this.staff.findContact(data.staffUserId);
    if (!contact) return { sent: false, reason: 'no_recipient' };
    if (contact.status === StaffUserStatus.DEACTIVATED)
      return { sent: false, reason: 'deactivated' };

    const settings = await this.settings.get();
    const locale = contact.preferredLocale;
    const email = renderStaffEmail(data.template, locale, {
      brandName: locale === 'ur' ? settings.brandNameUr : settings.brandNameEn,
      fullName: contact.fullName,
      link: staffEmailLink(this.config.get('WEB_BASE_URL'), data.template, locale, data.token),
    });
    const result = await this.provider.send({ to: contact.email, locale, ...email });
    this.logger.log(
      {
        template: data.template,
        to: maskEmail(contact.email),
        provider: this.provider.name,
        providerMessageId: result.providerMessageId,
      },
      'Email sent',
    );
    return { sent: true, providerMessageId: result.providerMessageId };
  }
}
