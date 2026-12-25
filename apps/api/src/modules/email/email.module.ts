import { Module } from '@nestjs/common';
import { AppConfig } from '../../core/config/app-config.service';
import { QueuesModule } from '../../core/queues/queues.module';
import { SettingsModule } from '../settings/settings.module';
import { StaffModule } from '../staff/staff.module';
import { EmailProcessor } from './processors/email.processor';
import { EMAIL_PROVIDER, type EmailProvider } from './providers/email-provider.interface';
import { MockEmailProvider } from './providers/mock/mock-email.provider';
import { SmtpEmailProvider } from './providers/smtp/smtp-email.provider';
import { EmailService } from './services/email.service';

/** Queues emails (api and worker). */
@Module({
  imports: [QueuesModule],
  providers: [EmailService],
  exports: [EmailService],
})
export class EmailModule {}

/** Sends queued emails through the configured provider (worker only). */
@Module({
  imports: [StaffModule, SettingsModule],
  providers: [
    {
      provide: EMAIL_PROVIDER,
      inject: [AppConfig],
      useFactory: (config: AppConfig): EmailProvider =>
        config.get('EMAIL_PROVIDER') === 'mock'
          ? new MockEmailProvider()
          : new SmtpEmailProvider(config),
    },
    EmailProcessor,
  ],
  exports: [EMAIL_PROVIDER],
})
export class EmailWorkerModule {}
