import { MESSAGE_EVENTS, type MessageEvent, type MessageVariable } from './message-events';

const PLACEHOLDER = /\{\{\s*([A-Za-z_]+)\s*\}\}/g;

/** The placeholder names in a text, each once. */
export function templatePlaceholders(text: string): string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((m) => m[1]!))];
}

/** Replaces `{{name}}` with its value; a placeholder without one becomes empty. */
export function fillTemplate(
  text: string,
  values: Partial<Record<MessageVariable, string>>,
): string {
  return text.replace(PLACEHOLDER, (_match, name: string) => values[name as MessageVariable] ?? '');
}

export interface TemplateProblems {
  /** Placeholders this event does not have. */
  unknown: string[];
  /** Placeholders the body must have. */
  missing: MessageVariable[];
  /** `{{` or `}}` that is not part of a placeholder. */
  malformed: boolean;
}

/** What is wrong with an edited template. Used by the API and the admin form. */
export function templateProblems(
  event: MessageEvent,
  body: string,
  subject = '',
): TemplateProblems {
  const { variables, required } = MESSAGE_EVENTS[event];
  const inBody = templatePlaceholders(body);
  const used = new Set([...inBody, ...templatePlaceholders(subject)]);
  return {
    unknown: [...used].filter((name) => !(variables as readonly string[]).includes(name)),
    missing: required.filter((name) => !inBody.includes(name)),
    malformed: /\{\{|\}\}/.test(`${subject}\n${body}`.replace(PLACEHOLDER, '')),
  };
}

export function hasTemplateProblems(problems: TemplateProblems): boolean {
  return problems.malformed || problems.unknown.length > 0 || problems.missing.length > 0;
}

// GSM 03.38: what fits 160 characters to an SMS. Anything else, such as Urdu, needs UCS-2.
const GSM_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
/** Sent as two characters. */
const GSM_EXTENDED = '^{}\\[~]|€';

export interface SmsSize {
  encoding: 'GSM-7' | 'UCS-2';
  /** Characters as the network counts them. */
  length: number;
  /** Text messages the customer is billed as. */
  segments: number;
}

/** How many SMS a text takes: 160 characters (153 in parts), or 70 (67) with Urdu. */
export function smsSize(text: string): SmsSize {
  let gsmLength = 0;
  let gsm = true;
  for (const char of text) {
    if (GSM_BASIC.includes(char)) gsmLength += 1;
    else if (GSM_EXTENDED.includes(char)) gsmLength += 2;
    else {
      gsm = false;
      break;
    }
  }
  // text.length counts UTF-16 units, which is what UCS-2 sends.
  const length = gsm ? gsmLength : text.length;
  const [single, part] = gsm ? [160, 153] : [70, 67];
  return {
    encoding: gsm ? 'GSM-7' : 'UCS-2',
    length,
    segments: length <= single ? (length === 0 ? 0 : 1) : Math.ceil(length / part),
  };
}
