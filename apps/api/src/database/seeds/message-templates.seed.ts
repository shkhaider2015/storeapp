import { type Locale, MessageChannel, MessageEvent } from '@storeapp/shared';
import type { DataSource } from 'typeorm';
import { MessageTemplate } from '../../modules/messaging/entities/message-template.entity';

interface Text {
  subject?: string;
  body: string;
}

interface DefaultTemplate {
  event: MessageEvent;
  channel: MessageChannel;
  texts: Record<Locale, Text>;
}

const OTP_TEXTS: Record<Locale, Text> = {
  en: {
    body: '{{code}} is your {{brand}} code. It works for {{minutes}} minutes. Do not share it.',
  },
  ur: { body: '{{brand}} کوڈ: {{code}}\nیہ {{minutes}} منٹ تک کارآمد ہے۔ کسی کو نہ بتائیں۔' },
};

// Short: an Urdu SMS part holds 67 characters, and the link needs most of one.
const ORDER_CONFIRMATION_TEXTS: Record<Locale, Text> = {
  en: { body: '{{brand}}: we got your order {{orderNumber}}, total {{total}}. Track it: {{link}}' },
  ur: { body: '{{brand}}: آپ کا آرڈر {{orderNumber}} موصول ہو گیا۔ کل رقم {{total}}\n{{link}}' },
};
const ORDER_CANCELLED_TEXTS: Record<Locale, Text> = {
  en: { body: '{{brand}}: your order {{orderNumber}} is cancelled. Details: {{link}}' },
  ur: { body: '{{brand}}: آپ کا آرڈر {{orderNumber}} منسوخ ہو گیا۔\n{{link}}' },
};

const ORDER_UPDATED_TEXTS: Record<Locale, Text> = {
  en: { body: '{{brand}}: your order {{orderNumber}} was updated, total now {{total}}. {{link}}' },
  ur: {
    body: '{{brand}}: آپ کے آرڈر {{orderNumber}} میں تبدیلی ہوئی۔ اب کل رقم {{total}}\n{{link}}',
  },
};
const ORDER_TRACKING_LINK_TEXTS: Record<Locale, Text> = {
  en: { body: '{{brand}}: follow your order {{orderNumber}} here: {{link}}' },
  ur: { body: '{{brand}}: اپنے آرڈر {{orderNumber}} کی صورتحال یہاں دیکھیں\n{{link}}' },
};

/**
 * First texts of every customer message (docs/02-data-model.md §2). SUPER_ADMIN edits them
 * in the admin panel; WhatsApp also needs the id of its approved template there.
 */
export const DEFAULT_MESSAGE_TEMPLATES: readonly DefaultTemplate[] = [
  { event: MessageEvent.OTP, channel: MessageChannel.SMS, texts: OTP_TEXTS },
  { event: MessageEvent.OTP, channel: MessageChannel.WHATSAPP, texts: OTP_TEXTS },
  {
    event: MessageEvent.EMAIL_VERIFY,
    channel: MessageChannel.EMAIL,
    texts: {
      en: {
        subject: 'Confirm your email for {{brand}}',
        body: `Hello {{name}},

Confirm your email address to use it with your {{brand}} account:

{{link}}

The link works once and expires in {{hours}} hours.

If you did not ask for this, ignore this email.`,
      },
      ur: {
        subject: '{{brand}} کے لیے اپنے ای میل کی تصدیق کریں',
        body: `السلام علیکم {{name}}،

اپنے {{brand}} اکاؤنٹ کے ساتھ یہ ای میل استعمال کرنے کے لیے اس کی تصدیق کریں:

{{link}}

یہ لنک صرف ایک بار کام کرتا ہے اور {{hours}} گھنٹوں میں ختم ہو جائے گا۔

اگر آپ نے یہ درخواست نہیں کی تو اس ای میل کو نظر انداز کر دیں۔`,
      },
    },
  },
  {
    event: MessageEvent.PASSWORD_RESET,
    channel: MessageChannel.EMAIL,
    texts: {
      en: {
        subject: 'Reset your {{brand}} password',
        body: `Hello {{name}},

We received a request to reset your password. Choose a new one here:

{{link}}

The link works once and expires in {{minutes}} minutes.

If you did not ask for this, ignore this email. Your password stays the same.`,
      },
      ur: {
        subject: 'اپنا {{brand}} پاس ورڈ دوبارہ ترتیب دیں',
        body: `السلام علیکم {{name}}،

ہمیں آپ کا پاس ورڈ دوبارہ ترتیب دینے کی درخواست موصول ہوئی ہے۔ یہاں نیا پاس ورڈ منتخب کریں:

{{link}}

یہ لنک صرف ایک بار کام کرتا ہے اور {{minutes}} منٹ میں ختم ہو جائے گا۔

اگر آپ نے یہ درخواست نہیں کی تو اس ای میل کو نظر انداز کر دیں۔ آپ کا پاس ورڈ تبدیل نہیں ہوگا۔`,
      },
    },
  },
  {
    event: MessageEvent.ACCOUNT_EXISTS,
    channel: MessageChannel.EMAIL,
    texts: {
      en: {
        subject: 'You already have a {{brand}} account',
        body: `Hello {{name}},

Somebody tried to sign up at {{brand}} with this email address, but you already have an account. Sign in here:

{{link}}

If you forgot your password, choose "Forgot password" on that page.

If it was not you, there is nothing to do. Your account has not changed.`,
      },
      ur: {
        subject: 'آپ کا {{brand}} اکاؤنٹ پہلے سے موجود ہے',
        body: `السلام علیکم {{name}}،

کسی نے اس ای میل سے {{brand}} پر اکاؤنٹ بنانے کی کوشش کی ہے، لیکن آپ کا اکاؤنٹ پہلے سے موجود ہے۔ یہاں سائن ان کریں:

{{link}}

اگر آپ پاس ورڈ بھول گئے ہیں تو اسی صفحے پر "پاس ورڈ بھول گئے" منتخب کریں۔

اگر یہ آپ نہیں تھے تو آپ کو کچھ کرنے کی ضرورت نہیں۔ آپ کا اکاؤنٹ تبدیل نہیں ہوا۔`,
      },
    },
  },
  {
    event: MessageEvent.ORDER_CONFIRMATION,
    channel: MessageChannel.SMS,
    texts: ORDER_CONFIRMATION_TEXTS,
  },
  {
    event: MessageEvent.ORDER_CONFIRMATION,
    channel: MessageChannel.WHATSAPP,
    texts: ORDER_CONFIRMATION_TEXTS,
  },
  {
    event: MessageEvent.ORDER_CONFIRMATION,
    channel: MessageChannel.EMAIL,
    texts: {
      en: {
        subject: 'Your {{brand}} order {{orderNumber}}',
        body: `Hello {{name}},

Thank you for your order {{orderNumber}}. The total is {{total}}.

We will confirm it shortly and send it to you. Follow it here at any time:

{{link}}`,
      },
      ur: {
        subject: 'آپ کا {{brand}} آرڈر {{orderNumber}}',
        body: `السلام علیکم {{name}}،

آپ کے آرڈر {{orderNumber}} کا شکریہ۔ کل رقم {{total}} ہے۔

ہم جلد اس کی تصدیق کر کے اسے آپ کو بھیج دیں گے۔ آپ اسے کسی بھی وقت یہاں دیکھ سکتے ہیں:

{{link}}`,
      },
    },
  },
  {
    event: MessageEvent.ORDER_CANCELLED,
    channel: MessageChannel.SMS,
    texts: ORDER_CANCELLED_TEXTS,
  },
  {
    event: MessageEvent.ORDER_CANCELLED,
    channel: MessageChannel.WHATSAPP,
    texts: ORDER_CANCELLED_TEXTS,
  },
  {
    event: MessageEvent.ORDER_CANCELLED,
    channel: MessageChannel.EMAIL,
    texts: {
      en: {
        subject: 'Your {{brand}} order {{orderNumber}} is cancelled',
        body: `Hello {{name}},

Your order {{orderNumber}} is cancelled. If you already paid for it, we will contact you about the refund.

{{link}}`,
      },
      ur: {
        subject: 'آپ کا {{brand}} آرڈر {{orderNumber}} منسوخ ہو گیا',
        body: `السلام علیکم {{name}}،

آپ کا آرڈر {{orderNumber}} منسوخ ہو گیا ہے۔ اگر آپ اس کی ادائیگی کر چکے ہیں تو ہم رقم کی واپسی کے لیے آپ سے رابطہ کریں گے۔

{{link}}`,
      },
    },
  },
  { event: MessageEvent.ORDER_UPDATED, channel: MessageChannel.SMS, texts: ORDER_UPDATED_TEXTS },
  {
    event: MessageEvent.ORDER_UPDATED,
    channel: MessageChannel.WHATSAPP,
    texts: ORDER_UPDATED_TEXTS,
  },
  {
    event: MessageEvent.ORDER_UPDATED,
    channel: MessageChannel.EMAIL,
    texts: {
      en: {
        subject: 'Your {{brand}} order {{orderNumber}} was updated',
        body: `Hello {{name}},

We changed your order {{orderNumber}} as agreed with you. It now costs {{total}}.

See the order and follow it here:

{{link}}`,
      },
      ur: {
        subject: 'آپ کے {{brand}} آرڈر {{orderNumber}} میں تبدیلی',
        body: `السلام علیکم {{name}}،

آپ سے طے شدہ بات کے مطابق ہم نے آپ کے آرڈر {{orderNumber}} میں تبدیلی کی ہے۔ اب اس کی کل رقم {{total}} ہے۔

آرڈر یہاں دیکھیں:

{{link}}`,
      },
    },
  },
  {
    event: MessageEvent.ORDER_TRACKING_LINK,
    channel: MessageChannel.SMS,
    texts: ORDER_TRACKING_LINK_TEXTS,
  },
  {
    event: MessageEvent.ORDER_TRACKING_LINK,
    channel: MessageChannel.WHATSAPP,
    texts: ORDER_TRACKING_LINK_TEXTS,
  },
];

/** Adds templates that are missing; never overwrites edited ones. Returns how many it added. */
export async function seedMessageTemplates(dataSource: DataSource): Promise<number> {
  const rows = DEFAULT_MESSAGE_TEMPLATES.flatMap(({ event, channel, texts }) =>
    (['en', 'ur'] as const).map((locale) => {
      const row = dataSource.manager.create(MessageTemplate, {
        event,
        channel,
        locale,
        subject: texts[locale].subject ?? null,
        body: texts[locale].body,
      });
      row.assignId();
      return row;
    }),
  );
  const result = await dataSource
    .createQueryBuilder()
    .insert()
    .into(MessageTemplate)
    .values(rows)
    .orIgnore()
    .execute();
  return (result.raw as unknown[]).length;
}
