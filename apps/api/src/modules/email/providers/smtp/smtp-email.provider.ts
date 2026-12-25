import { createTransport, type Transporter } from 'nodemailer';
import { type AppConfig } from '../../../../core/config/app-config.service';
import {
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from '../email-provider.interface';

/** SMTP delivery: Mailpit in development (http://localhost:8025), any SMTP relay elsewhere. */
export class SmtpEmailProvider implements EmailProvider {
  readonly name = 'smtp';
  private readonly transport: Transporter;
  private readonly from: string;

  constructor(config: AppConfig) {
    const user = config.get('SMTP_USER');
    this.transport = createTransport({
      host: config.get('SMTP_HOST'),
      port: config.get('SMTP_PORT'),
      secure: config.get('SMTP_SECURE'),
      auth: user ? { user, pass: config.get('SMTP_PASSWORD') ?? '' } : undefined,
    });
    this.from = config.get('EMAIL_FROM');
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const info = (await this.transport.sendMail({
      from: this.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      headers: { 'Content-Language': message.locale },
    })) as { messageId?: string };
    return { providerMessageId: info.messageId ?? null };
  }
}
