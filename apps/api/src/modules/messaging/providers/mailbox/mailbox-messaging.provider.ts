import { type EmailProvider } from '../../../email/providers/email-provider.interface';
import {
  type DeliveryReport,
  type MessagingProvider,
  type MessagingSendResult,
  type OutgoingMessage,
} from '../messaging-provider.interface';

/**
 * Development only: text messages arrive as emails in Mailpit (http://localhost:8025), so
 * phone sign-in can be tried without an SMS account and without codes in the logs.
 */
export class MailboxMessagingProvider implements MessagingProvider {
  readonly name = 'mailbox';
  readonly capabilities = { sms: true, whatsapp: true, deliveryReports: false };

  constructor(private readonly email: EmailProvider) {}

  async send(message: OutgoingMessage): Promise<MessagingSendResult> {
    await this.email.send({
      to: `${message.to.replace('+', '')}@${message.channel.toLowerCase()}.local`,
      subject: `${message.channel} ${message.to}`,
      text: message.body,
      locale: 'en',
    });
    return { providerMessageId: message.messageId };
  }

  parseStatusCallback(): DeliveryReport | null {
    return null;
  }
}
