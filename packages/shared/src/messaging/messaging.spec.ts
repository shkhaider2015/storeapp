import {
  fillTemplate,
  hasTemplateProblems,
  MESSAGE_EVENTS,
  MessageEvent,
  smsSize,
  templatePlaceholders,
  templateProblems,
} from '../index';

describe('message templates', () => {
  it('fills placeholders, with or without spaces, and drops ones without a value', () => {
    expect(
      fillTemplate('{{code}} is your {{ brand }} code{{name}}.', { code: '12', brand: 'X' }),
    ).toBe('12 is your X code.');
  });

  it('never expands placeholders that come from a value', () => {
    expect(fillTemplate('Hello {{name}}', { name: '{{code}}', code: '123456' })).toBe(
      'Hello {{code}}',
    );
  });

  it('lists each placeholder once', () => {
    expect(templatePlaceholders('{{a}} {{b}} {{a}}')).toEqual(['a', 'b']);
  });

  it.each([
    ['{{code}} is your {{brand}} code', { unknown: [], missing: [], malformed: false }],
    ['Your {{brand}} code', { unknown: [], missing: ['code'], malformed: false }],
    ['{{code}} {{password}}', { unknown: ['password'], missing: [], malformed: false }],
    ['{{code}} {{brand', { unknown: [], missing: [], malformed: true }],
  ])('checks an OTP text: %s', (body, expected) => {
    const problems = templateProblems(MessageEvent.OTP, body);
    expect(problems).toEqual(expected);
    expect(hasTemplateProblems(problems)).toBe(body !== '{{code}} is your {{brand}} code');
  });

  it('a required placeholder must be in the body, not only in the subject', () => {
    expect(templateProblems(MessageEvent.EMAIL_VERIFY, 'Hello', 'Open {{link}}').missing).toEqual([
      'link',
    ]);
  });

  it('every event only requires and sends placeholders it has', () => {
    for (const { variables, required, whatsappVariables = [] } of Object.values(MESSAGE_EVENTS)) {
      for (const name of [...required, ...whatsappVariables]) expect(variables).toContain(name);
    }
  });
});

describe('smsSize', () => {
  it.each([
    ['', 'GSM-7', 0, 0],
    ['a'.repeat(160), 'GSM-7', 160, 1],
    ['a'.repeat(161), 'GSM-7', 161, 2],
    ['a'.repeat(307), 'GSM-7', 307, 3],
    ['€'.repeat(80), 'GSM-7', 160, 1],
    ['ک'.repeat(70), 'UCS-2', 70, 1],
    ['ک'.repeat(71), 'UCS-2', 71, 2],
    [`${'a'.repeat(70)}’`, 'UCS-2', 71, 2],
  ])('%#: counts segments', (text, encoding, length, segments) => {
    expect(smsSize(text)).toEqual({ encoding, length, segments });
  });
});
