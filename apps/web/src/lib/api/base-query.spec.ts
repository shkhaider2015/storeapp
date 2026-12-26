import type { BaseQueryApi } from '@reduxjs/toolkit/query';
import { ErrorCode } from '@storeapp/shared';
import { customerSessionEnded, sessionEnded } from '@/features/auth/auth-slice';
import { baseQuery } from './base-query';

// Node's Request needs absolute URLs; the browser resolves `/api/v1/...` against the page.
const NativeRequest = globalThis.Request;
beforeAll(() => {
  globalThis.Request = class extends NativeRequest {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(typeof input === 'string' ? new URL(input, 'http://localhost') : input, init);
    }
  } as typeof Request;
});
afterAll(() => {
  globalThis.Request = NativeRequest;
});

type Reply = { status: number; body?: unknown };
let replies: Record<string, Reply[]>;
let requests: Request[];

beforeEach(() => {
  requests = [];
  replies = {};
  globalThis.fetch = jest.fn(async (input: RequestInfo | URL) => {
    const request = input as Request;
    requests.push(request);
    const path = new URL(request.url).pathname;
    const reply = replies[path]?.shift() ?? { status: 404 };
    return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
});

afterEach(() => {
  delete (globalThis as { document?: unknown }).document;
});

function api(): BaseQueryApi & { dispatch: jest.Mock } {
  return {
    signal: new AbortController().signal,
    abort: jest.fn(),
    dispatch: jest.fn(),
    getState: () => ({}),
    extra: undefined,
    endpoint: 'test',
    type: 'query',
  };
}

const unauthorized: Reply = { status: 401, body: { error: { code: ErrorCode.UNAUTHENTICATED } } };
const ok = (data: unknown): Reply => ({ status: 200, body: { data } });

describe('baseQuery', () => {
  it('sends the CSRF cookie back as a header (double submit)', async () => {
    (globalThis as { document?: unknown }).document = { cookie: 'theme=dark; sa_csrf=abc%3D123' };
    replies['/api/v1/staff'] = [ok([])];
    await baseQuery('/staff', api(), {});
    expect(requests[0]!.headers.get('X-CSRF-Token')).toBe('abc=123');
    expect(requests[0]!.credentials).toBe('same-origin');
  });

  it('keeps the API envelope on success', async () => {
    replies['/api/v1/staff'] = [ok([{ id: 1 }])];
    await expect(baseQuery('/staff', api(), {})).resolves.toMatchObject({
      data: { data: [{ id: 1 }] },
    });
  });

  it('refreshes once on 401 and retries the request', async () => {
    replies['/api/v1/staff'] = [unauthorized, ok('after refresh')];
    replies['/api/v1/auth/staff/refresh'] = [{ status: 204 }];
    const a = api();
    const result = await baseQuery('/staff', a, {});
    expect(result).toMatchObject({ data: { data: 'after refresh' } });
    expect(requests.map((r) => new URL(r.url).pathname)).toEqual([
      '/api/v1/staff',
      '/api/v1/auth/staff/refresh',
      '/api/v1/staff',
    ]);
    expect(a.dispatch).not.toHaveBeenCalled();
  });

  it('shares one refresh between requests that fail together', async () => {
    replies['/api/v1/staff'] = [unauthorized, ok('staff')];
    replies['/api/v1/roles'] = [unauthorized, ok('roles')];
    replies['/api/v1/auth/staff/refresh'] = [{ status: 204 }];
    const results = await Promise.all([
      baseQuery('/staff', api(), {}),
      baseQuery('/roles', api(), {}),
    ]);
    expect(results.map((r) => r.data)).toEqual([{ data: 'staff' }, { data: 'roles' }]);
    expect(requests.filter((r) => r.url.endsWith('/auth/staff/refresh'))).toHaveLength(1);
  });

  it('ends the session when the refresh fails', async () => {
    replies['/api/v1/staff'] = [unauthorized];
    replies['/api/v1/auth/staff/refresh'] = [unauthorized];
    const a = api();
    const result = await baseQuery('/staff', a, {});
    expect(result.error).toMatchObject({ status: 401, code: ErrorCode.UNAUTHENTICATED });
    expect(a.dispatch).toHaveBeenCalledWith(sessionEnded());
  });

  it('never refreshes for the sign-in requests themselves', async () => {
    replies['/api/v1/auth/staff/login'] = [unauthorized];
    const a = api();
    const result = await baseQuery({ url: '/auth/staff/login', method: 'POST', body: {} }, a, {});
    expect(result.error?.status).toBe(401);
    expect(requests).toHaveLength(1);
    expect(a.dispatch).not.toHaveBeenCalled();
  });

  describe('customer session', () => {
    const cookies = (cookie: string) => {
      (globalThis as { document?: unknown }).document = { cookie };
    };

    it('has its own CSRF token and refresh', async () => {
      cookies('sa_csrf=staff; sa_customer_csrf=customer');
      replies['/api/v1/account/profile'] = [unauthorized, ok('profile')];
      replies['/api/v1/auth/customer/refresh'] = [{ status: 200 }];
      const result = await baseQuery('/account/profile', api(), {});
      expect(result).toMatchObject({ data: { data: 'profile' } });
      expect(requests.map((r) => r.headers.get('X-CSRF-Token'))).toEqual(
        requests.map(() => 'customer'),
      );
      expect(requests[1]!.url).toContain('/auth/customer/refresh');
    });

    it('borrows the staff token to sign in next to a staff session', async () => {
      cookies('sa_csrf=staff');
      await baseQuery({ url: '/auth/customer/login', method: 'POST' }, api(), {});
      expect(requests[0]!.headers.get('X-CSRF-Token')).toBe('staff');
    });

    it('ends without ending the staff one', async () => {
      replies['/api/v1/account/addresses'] = [unauthorized];
      replies['/api/v1/auth/customer/refresh'] = [unauthorized];
      const a = api();
      await baseQuery('/account/addresses', a, {});
      expect(a.dispatch.mock.calls).toEqual([[customerSessionEnded()]]);
    });

    it('is refreshed for the cart, which goes on as a guest’s when it is over', async () => {
      cookies('sa_csrf=staff; sa_customer_csrf=customer');
      replies['/api/v1/store/cart'] = [unauthorized, ok('mine'), unauthorized, ok('guest')];
      replies['/api/v1/auth/customer/refresh'] = [{ status: 200 }, unauthorized];
      const a = api();
      expect(await baseQuery('/store/cart', a, {})).toMatchObject({ data: { data: 'mine' } });
      expect(await baseQuery('/store/cart', a, {})).toMatchObject({ data: { data: 'guest' } });
      expect(requests[0]!.headers.get('X-CSRF-Token')).toBe('customer');
      expect(a.dispatch).not.toHaveBeenCalled();
    });

    it.each(['/store/checkout/quote', '/store/orders/ORD-2026-000123'])(
      'is refreshed for %s, which guests may use too',
      async (url) => {
        cookies('sa_customer_csrf=customer');
        replies[`/api/v1${url}`] = [unauthorized, ok('guest')];
        replies['/api/v1/auth/customer/refresh'] = [unauthorized];
        const a = api();
        expect(await baseQuery(url, a, {})).toMatchObject({ data: { data: 'guest' } });
        expect(a.dispatch).not.toHaveBeenCalled();
      },
    );

    it('is not refreshed for a wrong password', async () => {
      replies['/api/v1/auth/customer/verify-email'] = [unauthorized];
      await baseQuery({ url: '/auth/customer/verify-email', method: 'POST' }, api(), {});
      expect(requests).toHaveLength(1);
    });
  });

  it('reports a network failure as NETWORK_ERROR', async () => {
    globalThis.fetch = jest.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    const result = await baseQuery('/staff', api(), {});
    expect(result.error).toEqual({ status: 0, code: 'NETWORK_ERROR', details: [] });
  });
});
