import {
  isSensitiveKey,
  maskEmail,
  maskPhone,
  maskText,
  REDACTED,
  redact,
  scrubText,
} from './redaction';

describe('redaction', () => {
  it.each([
    'password',
    'newPassword',
    'password_hash',
    'accessToken',
    'refresh_token',
    'otp',
    'OTP',
    'Authorization',
    'cookie',
    'x-csrf-token',
    'clientSecret',
    'card_number',
    'cvv',
    'payee_details',
  ])('treats %s as sensitive', (key) => expect(isSensitiveKey(key)).toBe(true));

  it.each(['name', 'email', 'status', 'orderNumber', 'total'])('keeps %s', (key) =>
    expect(isSensitiveKey(key)).toBe(false),
  );

  it('redacts nested objects and arrays without mutating the input', () => {
    const input = {
      user: { email: 'a@b.co', password: 'hunter2' },
      headers: { authorization: 'Bearer x', 'content-type': 'application/json' },
      attempts: [{ otp: '123456', ok: false }],
    };
    const out = redact(input);
    expect(out.user.password).toBe(REDACTED);
    expect(out.headers.authorization).toBe(REDACTED);
    expect(out.headers['content-type']).toBe('application/json');
    expect(out.attempts[0]?.otp).toBe(REDACTED);
    expect(input.user.password).toBe('hunter2');
  });

  it('masks emails, Pakistani phones and card numbers in text', () => {
    const text =
      'Call +92 300 1234567 or 03001234567, mail ali@example.pk, card 4111 1111 1111 1111';
    const out = scrubText(text);
    expect(out).not.toMatch(/1234567|ali@example|4111/);
    expect(out).toContain('[phone]');
    expect(out).toContain('[email]');
    expect(out).toContain('[card]');
  });

  it('leaves order numbers and amounts alone', () => {
    expect(scrubText('Order ORD-2026-000123 total 125000')).toBe(
      'Order ORD-2026-000123 total 125000',
    );
  });
});

describe('maskEmail', () => {
  it.each([
    ['ali.khan@example.pk', 'a***@example.pk'],
    ['x@y.co', 'x***@y.co'],
    ['not-an-email', '***'],
    ['@example.pk', '***'],
  ])('%s → %s', (input, expected) => {
    expect(maskEmail(input)).toBe(expected);
  });
});

describe('keys that look sensitive but are not', () => {
  it.each(['passwordChangeRequired', 'password_change_required', 'passwordChangedAt'])(
    '%s is kept',
    (key) => {
      expect(isSensitiveKey(key)).toBe(false);
      expect(redact({ [key]: true })).toEqual({ [key]: true });
    },
  );

  it('still redacts the password hash next to them', () => {
    expect(isSensitiveKey('passwordHash')).toBe(true);
  });

  it('masks phone numbers, names and addresses', () => {
    expect(maskPhone('+923001234567')).toBe('+92300***4567');
    expect(maskPhone('12345')).toBe('***');
    expect(maskText('Ayesha Khan')).toBe('A***');
    expect(maskText('عائشہ')).toBe('ع***');
    expect(maskText('')).toBe('');
  });
});
