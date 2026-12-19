import type { ErrorEvent } from '@sentry/nestjs';
import { scrubBreadcrumb, scrubEvent } from './scrub-event';

function event(overrides: Partial<ErrorEvent>): ErrorEvent {
  return { type: undefined, ...overrides } as ErrorEvent;
}

describe('scrubEvent', () => {
  it('removes secrets from headers, cookies and query strings', () => {
    const out = scrubEvent(
      event({
        request: {
          url: 'https://api.example.pk/api/v1/store/track?token=abc123&page=2',
          headers: { authorization: 'Bearer secret', cookie: 'sid=1', 'user-agent': 'jest' },
          cookies: { sid: '1' },
          query_string: 'token=abc123&page=2',
        },
      }),
    );
    expect(out.request?.headers).toEqual({
      authorization: '[REDACTED]',
      cookie: '[REDACTED]',
      'user-agent': 'jest',
    });
    expect(out.request?.cookies).toBeUndefined();
    expect(out.request?.url).not.toContain('abc123');
    expect(out.request?.query_string).not.toContain('abc123');
    expect(out.request?.query_string).toContain('page=2');
  });

  it('drops request bodies on auth, checkout, payment and webhook routes', () => {
    const out = scrubEvent(
      event({
        request: {
          url: 'https://x/api/v1/store/checkout/orders',
          data: { phone: '+923001234567' },
        },
      }),
    );
    expect(out.request?.data).toBeUndefined();
  });

  it('redacts sensitive keys in other request bodies', () => {
    const out = scrubEvent(
      event({
        request: { url: 'https://x/api/v1/admin/staff', data: { name: 'A', password: 'p' } },
      }),
    );
    expect(out.request?.data).toEqual({ name: 'A', password: '[REDACTED]' });
  });

  it('masks personal data in messages and exception values, and keeps only the user id', () => {
    const out = scrubEvent(
      event({
        message: 'Order for ali@example.pk failed',
        exception: { values: [{ type: 'Error', value: 'SMS to +92 300 1234567 failed' }] },
        user: { id: 'u1', email: 'ali@example.pk', ip_address: '1.2.3.4' },
      }),
    );
    expect(out.message).toBe('Order for [email] failed');
    expect(out.exception?.values?.[0]?.value).toBe('SMS to [phone] failed');
    expect(out.user).toEqual({ id: 'u1' });
  });
});

describe('scrubEvent stack frames', () => {
  it('scrubs source context and drops local variables', () => {
    const out = scrubEvent(
      event({
        exception: {
          values: [
            {
              type: 'Error',
              stacktrace: {
                frames: [
                  {
                    context_line: "notify('ali@example.pk')",
                    pre_context: ['const phone = "03001234567";'],
                    post_context: ['done()'],
                    vars: { password: 'p', email: 'ali@example.pk' },
                  },
                ],
              },
            },
          ],
        },
      }),
    );
    const frame = out.exception?.values?.[0]?.stacktrace?.frames?.[0];
    expect(frame?.context_line).toBe("notify('[email]')");
    expect(frame?.pre_context).toEqual(['const phone = "[phone]";']);
    expect(frame?.vars).toBeUndefined();
  });
});

describe('scrubBreadcrumb', () => {
  it('scrubs breadcrumb URLs and data', () => {
    const out = scrubBreadcrumb({
      message: 'call 03001234567',
      data: { url: '/x?otp=123456', token: 't' },
    });
    expect(out.message).toBe('call [phone]');
    expect(out.data).toEqual({ url: '/x?otp=%5BREDACTED%5D', token: '[REDACTED]' });
  });
});
