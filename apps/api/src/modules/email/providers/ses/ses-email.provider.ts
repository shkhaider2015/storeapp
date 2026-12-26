import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { type AppConfig } from '../../../../core/config/app-config.service';
import {
  type EmailMessage,
  type EmailProvider,
  type EmailSendResult,
} from '../email-provider.interface';

/** Amazon SES, the production provider (docs/07-integrations.md §4). */
export class SesEmailProvider implements EmailProvider {
  readonly name = 'ses';
  private readonly client: SESv2Client;
  private readonly from: string;

  constructor(config: AppConfig) {
    const accessKeyId = config.get('SES_ACCESS_KEY_ID');
    const secretAccessKey = config.get('SES_SECRET_ACCESS_KEY');
    this.client = new SESv2Client({
      region: config.get('SES_REGION'),
      // Without keys the SDK finds the server's IAM role by itself.
      credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    });
    this.from = config.get('EMAIL_FROM');
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const utf8 = (Data: string) => ({ Data, Charset: 'UTF-8' });
    const result = await this.client.send(
      new SendEmailCommand({
        FromEmailAddress: this.from,
        Destination: { ToAddresses: [message.to] },
        Content: {
          Simple: {
            Subject: utf8(message.subject),
            Body: { Text: utf8(message.text), ...(message.html && { Html: utf8(message.html) }) },
            Headers: [{ Name: 'Content-Language', Value: message.locale }],
          },
        },
      }),
    );
    return { providerMessageId: result.MessageId ?? null };
  }
}
