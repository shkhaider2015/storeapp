import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfig } from '../../core/config/app-config.service';
import { QueuesModule } from '../../core/queues/queues.module';
import { Customer } from '../customers/entities/customer.entity';
import { SmtpEmailProvider } from '../email/providers/smtp/smtp-email.provider';
import { Order } from '../orders/entities/order.entity';
import { SettingsModule } from '../settings/settings.module';
import { WebhooksModule } from '../webhooks/webhooks.module';
import { AdminMessageTemplatesController } from './controllers/admin-message-templates.controller';
import { TestMessagesController } from './controllers/test-messages.controller';
import { TwilioWebhookController } from './controllers/twilio-webhook.controller';
import { MessageLog } from './entities/message-log.entity';
import { MessageTemplate } from './entities/message-template.entity';
import { MessagingProcessor } from './processors/messaging.processor';
import { MailboxMessagingProvider } from './providers/mailbox/mailbox-messaging.provider';
import {
  MESSAGING_PROVIDER,
  type MessagingProvider,
} from './providers/messaging-provider.interface';
import { MockMessagingProvider } from './providers/mock/mock-messaging.provider';
import { TwilioMessagingProvider } from './providers/twilio/twilio-messaging.provider';
import { MessageLogService } from './services/message-log.service';
import { MessageSender } from './services/message-sender.service';
import { MessageTemplatesService } from './services/message-templates.service';
import { MessagingService } from './services/messaging.service';

function createMessagingProvider(config: AppConfig): MessagingProvider {
  switch (config.get('MESSAGING_PROVIDER')) {
    case 'twilio':
      return new TwilioMessagingProvider(config);
    case 'mailbox':
      return new MailboxMessagingProvider(new SmtpEmailProvider(config));
    case 'mock':
      return new MockMessagingProvider();
  }
}

/** Queues and logs messages to customers (api and worker). */
@Module({
  imports: [
    // Customer and Order too: message_logs refers to them.
    TypeOrmModule.forFeature([MessageLog, MessageTemplate, Customer, Order]),
    QueuesModule,
    SettingsModule,
    WebhooksModule,
  ],
  providers: [
    { provide: MESSAGING_PROVIDER, inject: [AppConfig], useFactory: createMessagingProvider },
    MessageLogService,
    MessageSender,
    MessageTemplatesService,
    MessagingService,
  ],
  exports: [
    MESSAGING_PROVIDER,
    MessageLogService,
    MessageSender,
    MessageTemplatesService,
    MessagingService,
  ],
})
export class MessagingModule {}

/** Admin templates and delivery reports (api only). */
@Module({
  imports: [MessagingModule, QueuesModule],
  controllers: [
    AdminMessageTemplatesController,
    TwilioWebhookController,
    ...(process.env.NODE_ENV === 'test' ? [TestMessagesController] : []),
  ],
})
export class MessagingHttpModule {}

/** Sends SMS and WhatsApp messages (worker only). */
@Module({
  imports: [MessagingModule],
  providers: [MessagingProcessor],
})
export class MessagingWorkerModule {}
