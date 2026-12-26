import { Module } from '@nestjs/common';
import { AppConfig } from '../../core/config/app-config.service';
import { QueuesModule } from '../../core/queues/queues.module';
import { MessagingModule } from '../messaging/messaging.module';
import { SettingsModule } from '../settings/settings.module';
import { StaffModule } from '../staff/staff.module';
import { EmailProcessor } from './processors/email.processor';
import { EMAIL_PROVIDER, type EmailProvider } from './providers/email-provider.interface';
import { MockEmailProvider } from './providers/mock/mock-email.provider';
import { SesEmailProvider } from './providers/ses/ses-email.provider';
import { SmtpEmailProvider } from './providers/smtp/smtp-email.provider';
import { EmailService } from './services/email.service';

function createEmailProvider(config: AppConfig): EmailProvider {
  switch (config.get('EMAIL_PROVIDER')) {
    case 'ses':
      return new SesEmailProvider(config);
    case 'smtp':
      return new SmtpEmailProvider(config);
    case 'mock':
      return new MockEmailProvider();
  }
}

/** Queues staff emails (api and worker). Customer emails go through MessagingService. */
@Module({
  imports: [QueuesModule],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}

/** Sends queued emails, to staff and customers, through the configured provider (worker only). */
@Module({
  imports: [StaffModule, SettingsModule, MessagingModule],
  providers: [
    { provide: EMAIL_PROVIDER, inject: [AppConfig], useFactory: createEmailProvider },
    EmailProcessor,
  ],
  exports: [EMAIL_PROVIDER],
})
export class EmailWorkerModule {}
