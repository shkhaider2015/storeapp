/** One email, already rendered in the recipient's language. */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** `ur` sets dir="rtl" in the HTML. */
  locale: 'en' | 'ur';
}

export interface EmailSendResult {
  providerMessageId: string | null;
}

/**
 * Email delivery behind an interface (CLAUDE.md rule 18): business code never imports a
 * concrete provider. The module picks SMTP (Mailpit in development) or the mock by
 * EMAIL_PROVIDER; a production provider (Amazon SES) is added the same way.
 */
export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export const EMAIL_PROVIDER = Symbol('EMAIL_PROVIDER');
