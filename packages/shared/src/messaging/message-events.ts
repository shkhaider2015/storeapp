import { OtpRules } from '../customers/customers';

/** How a customer message travels (`message_logs.channel`, `message_templates.channel`). */
export const MessageChannel = { SMS: 'SMS', WHATSAPP: 'WHATSAPP', EMAIL: 'EMAIL' } as const;
export type MessageChannel = (typeof MessageChannel)[keyof typeof MessageChannel];

/** Messages with an editable template. Later phases add their events here. */
export const MessageEvent = {
  OTP: 'OTP',
  EMAIL_VERIFY: 'EMAIL_VERIFY',
  PASSWORD_RESET: 'PASSWORD_RESET',
  /** Sent instead of EMAIL_VERIFY when somebody registers an address that has an account. */
  ACCOUNT_EXISTS: 'ACCOUNT_EXISTS',
  /** The order is placed: paid online, or cash on delivery. */
  ORDER_CONFIRMATION: 'ORDER_CONFIRMATION',
  ORDER_CANCELLED: 'ORDER_CANCELLED',
  /** Staff changed what the order costs. */
  ORDER_UPDATED: 'ORDER_UPDATED',
  /** Sent again by staff, or to a contact phone that was changed. */
  ORDER_TRACKING_LINK: 'ORDER_TRACKING_LINK',
} as const;
export type MessageEvent = (typeof MessageEvent)[keyof typeof MessageEvent];

/** Staff emails have fixed texts (apps/api/src/i18n/staff-emails.ts), but are logged too. */
export const StaffMessageEvent = {
  STAFF_INVITE: 'STAFF_INVITE',
  STAFF_PASSWORD_RESET: 'STAFF_PASSWORD_RESET',
} as const;
export type StaffMessageEvent = (typeof StaffMessageEvent)[keyof typeof StaffMessageEvent];

/** Every placeholder a template can use. */
export type MessageVariable =
  'brand' | 'name' | 'code' | 'link' | 'minutes' | 'hours' | 'orderNumber' | 'total';

export interface MessageEventDefinition {
  channels: readonly MessageChannel[];
  /** Placeholders the texts may use. */
  variables: readonly MessageVariable[];
  /** Placeholders without which the message is useless. */
  required: readonly MessageVariable[];
  /**
   * What a WhatsApp template gets as {{1}}, {{2}}, …, in this order. WhatsApp sends its own
   * approved text; ours is only for the log. Its authentication templates take the code alone.
   */
  whatsappVariables?: readonly MessageVariable[];
  /** Wait for a delivery report before trying WhatsApp. */
  fallbackAfterSeconds?: number;
  /** Not sent later than this: a code that has expired helps nobody. */
  validForSeconds?: number;
  /** Customers cannot sign in without it, so its SMS and email templates stay active. */
  essential: boolean;
}

export const MESSAGE_EVENTS: Record<MessageEvent, MessageEventDefinition> = {
  OTP: {
    channels: [MessageChannel.SMS, MessageChannel.WHATSAPP],
    variables: ['brand', 'code', 'minutes'],
    required: ['code'],
    whatsappVariables: ['code'],
    fallbackAfterSeconds: 120,
    validForSeconds: OtpRules.TTL_MINUTES * 60,
    essential: true,
  },
  EMAIL_VERIFY: {
    channels: [MessageChannel.EMAIL],
    variables: ['brand', 'name', 'link', 'hours'],
    required: ['link'],
    essential: true,
  },
  PASSWORD_RESET: {
    channels: [MessageChannel.EMAIL],
    variables: ['brand', 'name', 'link', 'minutes'],
    required: ['link'],
    essential: true,
  },
  ACCOUNT_EXISTS: {
    channels: [MessageChannel.EMAIL],
    variables: ['brand', 'name', 'link'],
    required: ['link'],
    essential: true,
  },
  ORDER_CONFIRMATION: {
    channels: [MessageChannel.SMS, MessageChannel.WHATSAPP, MessageChannel.EMAIL],
    variables: ['brand', 'name', 'orderNumber', 'total', 'link'],
    required: ['orderNumber', 'link'],
    whatsappVariables: ['name', 'orderNumber', 'total', 'link'],
    essential: false,
  },
  ORDER_CANCELLED: {
    channels: [MessageChannel.SMS, MessageChannel.WHATSAPP, MessageChannel.EMAIL],
    variables: ['brand', 'name', 'orderNumber', 'link'],
    required: ['orderNumber'],
    whatsappVariables: ['name', 'orderNumber', 'link'],
    essential: false,
  },
  ORDER_UPDATED: {
    channels: [MessageChannel.SMS, MessageChannel.WHATSAPP, MessageChannel.EMAIL],
    variables: ['brand', 'name', 'orderNumber', 'total', 'link'],
    required: ['orderNumber', 'total'],
    whatsappVariables: ['name', 'orderNumber', 'total', 'link'],
    essential: false,
  },
  ORDER_TRACKING_LINK: {
    channels: [MessageChannel.SMS, MessageChannel.WHATSAPP],
    variables: ['brand', 'name', 'orderNumber', 'link'],
    required: ['orderNumber', 'link'],
    whatsappVariables: ['name', 'orderNumber', 'link'],
    essential: false,
  },
};

/** Values that let the reader into an account: never stored in `message_logs`. */
export const SECRET_MESSAGE_VARIABLES: readonly MessageVariable[] = ['code', 'link'];

export const TemplateLimits = {
  SUBJECT_MAX: 200,
  /** About four Urdu segments. */
  SMS_BODY_MAX: 300,
  EMAIL_BODY_MAX: 5000,
  PROVIDER_REF_MAX: 100,
} as const;

export function templateBodyMax(channel: MessageChannel): number {
  return channel === MessageChannel.EMAIL
    ? TemplateLimits.EMAIL_BODY_MAX
    : TemplateLimits.SMS_BODY_MAX;
}
