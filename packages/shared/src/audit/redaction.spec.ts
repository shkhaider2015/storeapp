import { isSensitiveKey, REDACTED, redact, scrubText } from './redaction';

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
