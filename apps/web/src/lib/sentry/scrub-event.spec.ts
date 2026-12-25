import type { ErrorEvent } from '@sentry/nextjs';
import { REDACTED } from '@storeapp/shared';
import { scrubBreadcrumb, scrubEvent, scrubUrl } from './scrub-event';

describe('scrubUrl', () => {
  it('redacts secret-looking query values and the whole fragment', () => {
    expect(scrubUrl('https://shop.example/en/admin/reset-password?token=abc&page=2#t=secret')).toBe(
      `https://shop.example/en/admin/reset-password?token=${encodeURIComponent(REDACTED)}&page=2#${REDACTED}`,
    );
    expect(scrubUrl('/en/admin/staff?page=2')).toBe('/en/admin/staff?page=2');
    expect(scrubUrl(undefined)).toBeUndefined();
  });
});

describe('scrubEvent', () => {
  const event = (): ErrorEvent =>
    ({
      type: undefined,
      message: 'failed for ali.khan@example.pk',
      user: { id: 'u1', email: 'ali.khan@example.pk', ip_address: '1.2.3.4' },
      request: {
        url: 'https://shop.example/api/v1/staff?search=ali',
        cookies: { sa_staff_access: 'jwt' },
        headers: { Authorization: 'Bearer jwt', cookie: 'sa_csrf=x', 'user-agent': 'test' },
        data: { fullName: 'Ali', password: 'hunter2' },
      },
      exception: {
        values: [
          {
            value: 'card 4111 1111 1111 1111 declined',
            stacktrace: { frames: [{ vars: { password: 'x' }, context_line: 'call 03001234567' }] },
          },
        ],
      },
      extra: { token: 'abc', note: 'fine' },
    }) as ErrorEvent;

  it('drops cookies, secret headers and personal data', () => {
    const out = scrubEvent(event());
    expect(out.request?.cookies).toBeUndefined();
    expect(out.request?.headers).toEqual({
      Authorization: REDACTED,
      cookie: REDACTED,
      'user-agent': 'test',
    });
    expect(out.request?.data).toEqual({ fullName: 'Ali', password: REDACTED });
    expect(out.user).toEqual({ id: 'u1' });
    expect(out.message).not.toContain('ali.khan@example.pk');
    expect(out.extra).toEqual({ token: REDACTED, note: 'fine' });
  });

  it('scrubs exception text and stack frames', () => {
    const ex = scrubEvent(event()).exception!.values![0]!;
    expect(ex.value).not.toMatch(/4111/);
    expect(ex.stacktrace!.frames![0]!.vars).toBeUndefined();
    expect(ex.stacktrace!.frames![0]!.context_line).not.toContain('03001234567');
  });

  it('never sends request bodies of sign-in and password requests', () => {
    const e = event();
    e.request!.url = 'https://shop.example/api/v1/auth/staff/login';
    e.request!.data = { email: 'a@b.pk', note: 'anything' };
    expect(scrubEvent(e).request?.data).toBeUndefined();
  });
});

describe('scrubBreadcrumb', () => {
  it('drops typing breadcrumbs and scrubs navigation URLs', () => {
    expect(scrubBreadcrumb({ category: 'ui.input', message: 'typed' })).toBeNull();
    const crumb = scrubBreadcrumb({
      category: 'navigation',
      data: { from: '/en/admin/accept-invite#token', to: '/en/admin?token=x' },
    })!;
    expect(crumb.data).toEqual({
      from: `/en/admin/accept-invite#${REDACTED}`,
      to: `/en/admin?token=${encodeURIComponent(REDACTED)}`,
    });
  });
});
