import { type Locale, StaffAuthRules } from '@storeapp/shared';

/**
 * Staff account emails in English and Urdu (CLAUDE.md rule 20), chosen by the staff
 * user's preferred locale. Customer-facing templates are editable in the admin from
 * Phase 9 (`message_templates`); these staff emails are fixed defaults.
 */
export const StaffEmailTemplate = {
  INVITE: 'staff-invite',
  PASSWORD_RESET: 'staff-password-reset',
} as const;
export type StaffEmailTemplate = (typeof StaffEmailTemplate)[keyof typeof StaffEmailTemplate];

interface Strings {
  subject: string;
  greeting: string;
  intro: string;
  action: string;
  expiry: string;
  ignore: string;
}

type Vars = Record<'brand' | 'name' | 'hours' | 'minutes', string>;

const STRINGS: Record<StaffEmailTemplate, Record<Locale, Strings>> = {
  [StaffEmailTemplate.INVITE]: {
    en: {
      subject: 'You are invited to the {brand} admin panel',
      greeting: 'Hello {name},',
      intro: 'You have been invited to the {brand} admin panel. Set your password to get started.',
      action: 'Set your password',
      expiry: 'The link works once and expires in {hours} hours.',
      ignore: 'If you did not expect this email, you can ignore it.',
    },
    ur: {
      subject: '{brand} کے ایڈمن پینل میں آپ کو مدعو کیا گیا ہے',
      greeting: 'السلام علیکم {name}،',
      intro:
        'آپ کو {brand} کے ایڈمن پینل میں مدعو کیا گیا ہے۔ شروع کرنے کے لیے اپنا پاس ورڈ مقرر کریں۔',
      action: 'اپنا پاس ورڈ مقرر کریں',
      expiry: 'یہ لنک صرف ایک بار کام کرتا ہے اور {hours} گھنٹوں میں ختم ہو جائے گا۔',
      ignore: 'اگر آپ کو اس ای میل کی توقع نہیں تھی تو اسے نظر انداز کر دیں۔',
    },
  },
  [StaffEmailTemplate.PASSWORD_RESET]: {
    en: {
      subject: 'Reset your {brand} admin password',
      greeting: 'Hello {name},',
      intro:
        'We received a request to reset your password. Use the link below to choose a new one.',
      action: 'Choose a new password',
      expiry: 'The link works once and expires in {minutes} minutes.',
      ignore: 'If you did not ask for this, ignore this email. Your password stays the same.',
    },
    ur: {
      subject: '{brand} ایڈمن کا پاس ورڈ دوبارہ ترتیب دیں',
      greeting: 'السلام علیکم {name}،',
      intro:
        'ہمیں آپ کا پاس ورڈ دوبارہ ترتیب دینے کی درخواست موصول ہوئی ہے۔ نیا پاس ورڈ منتخب کرنے کے لیے نیچے دیا گیا لنک استعمال کریں۔',
      action: 'نیا پاس ورڈ منتخب کریں',
      expiry: 'یہ لنک صرف ایک بار کام کرتا ہے اور {minutes} منٹ میں ختم ہو جائے گا۔',
      ignore:
        'اگر آپ نے یہ درخواست نہیں کی تو اس ای میل کو نظر انداز کر دیں۔ آپ کا پاس ورڈ تبدیل نہیں ہوگا۔',
    },
  },
};

/** Web page that reads the token from the URL fragment (kept out of server logs and referrers). */
const LINK_PATHS: Record<StaffEmailTemplate, string> = {
  [StaffEmailTemplate.INVITE]: 'admin/accept-invite',
  [StaffEmailTemplate.PASSWORD_RESET]: 'admin/reset-password',
};

export function staffEmailLink(
  webBaseUrl: string,
  template: StaffEmailTemplate,
  locale: Locale,
  token: string,
): string {
  const base = webBaseUrl.replace(/\/+$/, '');
  return `${base}/${locale}/${LINK_PATHS[template]}#token=${encodeURIComponent(token)}`;
}

function fill(text: string, vars: Vars): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => vars[key as keyof Vars] ?? match);
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function renderStaffEmail(
  template: StaffEmailTemplate,
  locale: Locale,
  input: { brandName: string; fullName: string; link: string },
): RenderedEmail {
  const s = STRINGS[template][locale];
  const vars: Vars = {
    brand: input.brandName,
    name: input.fullName,
    hours: String(StaffAuthRules.INVITE_LINK_HOURS),
    minutes: String(StaffAuthRules.PASSWORD_RESET_LINK_MINUTES),
  };
  const line = (key: keyof Strings) => fill(s[key], vars);
  const subject = line('subject');
  const text = [
    line('greeting'),
    '',
    line('intro'),
    '',
    input.link,
    '',
    line('expiry'),
    '',
    line('ignore'),
  ].join('\n');
  const dir = locale === 'ur' ? 'rtl' : 'ltr';
  const p = (key: keyof Strings) => `<p>${escapeHtml(line(key))}</p>`;
  const html = [
    `<!doctype html><html lang="${locale}" dir="${dir}"><body>`,
    p('greeting'),
    p('intro'),
    `<p><a href="${escapeHtml(input.link)}">${escapeHtml(line('action'))}</a></p>`,
    p('expiry'),
    p('ignore'),
    '</body></html>',
  ].join('\n');
  return { subject, text, html };
}
