import { Controller, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ErrorCode, Permission, StaffUserStatus } from '@storeapp/shared';
import type { Request } from 'express';
import { type ClsService } from 'nestjs-cls';
import { type RequestContextStore } from '../context/request-context';
import { type AccessClaims, type AccessTokenService } from './access-token.service';
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  CUSTOMER_CSRF_COOKIE,
  CustomerCookie,
  StaffCookie,
} from './auth.constants';
import {
  AllowPasswordChangeRequired,
  CustomerOnly,
  CustomerOrGuest,
  Public,
  RequireAnyPermission,
  RequirePermissions,
  StaffOnly,
} from './auth.decorators';
import { type CustomerAccessService } from './customer-access.service';
import { type SessionStore } from './session.store';
import { type StaffAccess, type StaffAccessService } from './staff-access.service';
import { AuthGuard } from './auth.guard';

@Controller('admin/things')
class AdminThings {
  open() {}
  @Public() publicRoute() {}
  @StaffOnly() staffRoute() {}
  @RequirePermissions(Permission.ORDERS_VIEW, Permission.ORDERS_EDIT) allOf() {}
  @RequireAnyPermission(Permission.SHIPPING_MANAGE, Permission.COD_RULES) anyOf() {}
  @StaffOnly() @AllowPasswordChangeRequired() pendingOk() {}
}

@Controller('store/things')
class StoreThings {
  open() {}
  @CustomerOnly() mine() {}
  @CustomerOrGuest() either() {}
  @CustomerOrGuest({ expired: 'refuse' }) current() {}
}

const CLAIMS: AccessClaims = { sub: 'user-1', aud: 'staff', sid: 'sess-1', pv: 4, exp: 0 };
const ACCESS: StaffAccess = {
  userId: 'user-1',
  status: StaffUserStatus.ACTIVE,
  permsVersion: 4,
  passwordChangeRequired: false,
  roles: ['ADMIN'],
  permissions: [Permission.ORDERS_VIEW, Permission.COD_RULES],
};

function context(
  cls: new () => object,
  handler: string,
  req: Partial<Request> & { cookies?: Record<string, string> },
): ExecutionContext {
  const request = {
    method: 'GET',
    cookies: {},
    get: (name: string) => (req.headers as Record<string, string> | undefined)?.[name],
    ...req,
  };
  return {
    getType: () => 'http',
    getClass: () => cls,
    getHandler: () => (cls.prototype as Record<string, () => void>)[handler],
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
}

const signedIn = (extra: Partial<Request> & { cookies?: Record<string, string> } = {}) => ({
  ...extra,
  cookies: { [StaffCookie.ACCESS]: 'token', ...extra.cookies },
});

describe('AuthGuard', () => {
  let isActive: jest.Mock;
  let verify: jest.Mock;
  let exists: jest.Mock;
  let get: jest.Mock;
  let clsSet: jest.Mock;
  let guard: AuthGuard;

  beforeEach(() => {
    verify = jest.fn().mockReturnValue(CLAIMS);
    exists = jest.fn().mockResolvedValue(true);
    get = jest.fn().mockResolvedValue(ACCESS);
    isActive = jest.fn().mockResolvedValue(true);
    clsSet = jest.fn();
    guard = new AuthGuard(
      new Reflector(),
      { verify } as unknown as AccessTokenService,
      { exists } as unknown as SessionStore,
      { get } as unknown as StaffAccessService,
      { isActive } as unknown as CustomerAccessService,
      { set: clsSet } as unknown as ClsService<RequestContextStore>,
    );
  });

  const rejects = async (ctx: ExecutionContext, code: ErrorCode) =>
    expect(guard.canActivate(ctx)).rejects.toMatchObject({ code });

  it('lets public, non-admin routes through without a token', async () => {
    await expect(guard.canActivate(context(StoreThings, 'open', {}))).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
  });

  it('fails closed on admin routes without a staff policy, even marked @Public', async () => {
    await rejects(context(AdminThings, 'open', signedIn()), ErrorCode.FORBIDDEN);
    await rejects(context(AdminThings, 'publicRoute', signedIn()), ErrorCode.FORBIDDEN);
  });

  it('needs a token, a valid one, a live session, an active user and the current pv', async () => {
    await rejects(context(AdminThings, 'staffRoute', {}), ErrorCode.UNAUTHENTICATED);

    verify.mockReturnValueOnce(null);
    await rejects(context(AdminThings, 'staffRoute', signedIn()), ErrorCode.SESSION_EXPIRED);

    exists.mockResolvedValueOnce(false);
    await rejects(context(AdminThings, 'staffRoute', signedIn()), ErrorCode.SESSION_EXPIRED);

    get.mockResolvedValueOnce({ ...ACCESS, status: StaffUserStatus.DEACTIVATED });
    await rejects(context(AdminThings, 'staffRoute', signedIn()), ErrorCode.SESSION_EXPIRED);

    get.mockResolvedValueOnce({ ...ACCESS, permsVersion: 5 });
    await rejects(context(AdminThings, 'staffRoute', signedIn()), ErrorCode.SESSION_EXPIRED);

    get.mockResolvedValueOnce(null);
    await rejects(context(AdminThings, 'staffRoute', signedIn()), ErrorCode.SESSION_EXPIRED);
    expect(get).toHaveBeenLastCalledWith('user-1', 4);
  });

  it('answers 503 when the session store is down, instead of letting the request through', async () => {
    exists.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await rejects(context(AdminThings, 'staffRoute', signedIn()), ErrorCode.SERVICE_UNAVAILABLE);
  });

  it('checks all-of and any-of permission policies', async () => {
    await rejects(context(AdminThings, 'allOf', signedIn()), ErrorCode.FORBIDDEN);
    get.mockResolvedValueOnce({
      ...ACCESS,
      permissions: [Permission.ORDERS_VIEW, Permission.ORDERS_EDIT],
    });
    await expect(guard.canActivate(context(AdminThings, 'allOf', signedIn()))).resolves.toBe(true);
    await expect(guard.canActivate(context(AdminThings, 'anyOf', signedIn()))).resolves.toBe(true);
    get.mockResolvedValueOnce({ ...ACCESS, permissions: [Permission.ORDERS_VIEW] });
    await rejects(context(AdminThings, 'anyOf', signedIn()), ErrorCode.FORBIDDEN);
  });

  it('attaches the staff user to the request and the audit actor', async () => {
    const ctx = context(AdminThings, 'staffRoute', signedIn());
    await guard.canActivate(ctx);
    expect(ctx.switchToHttp().getRequest<Request>().staff).toEqual({
      id: 'user-1',
      sessionId: 'sess-1',
      roles: ['ADMIN'],
      permissions: ACCESS.permissions,
      passwordChangeRequired: false,
    });
    expect(clsSet).toHaveBeenCalledWith('actor', { type: 'STAFF', id: 'user-1', roles: ['ADMIN'] });
  });

  it('holds back staff with a temporary password, except on routes that allow it', async () => {
    get.mockResolvedValue({ ...ACCESS, passwordChangeRequired: true });
    await rejects(
      context(AdminThings, 'staffRoute', signedIn()),
      ErrorCode.PASSWORD_CHANGE_REQUIRED,
    );
    await expect(guard.canActivate(context(AdminThings, 'pendingOk', signedIn()))).resolves.toBe(
      true,
    );
  });

  describe('customers', () => {
    const customer = { ...CLAIMS, sub: 'customer-1', aud: 'customer' as const, pv: 0 };
    const asCustomer = { cookies: { [CustomerCookie.ACCESS]: 'token' } };
    const customerOf = (ctx: ExecutionContext) => ctx.switchToHttp().getRequest<Request>().customer;

    beforeEach(() => verify.mockReturnValue(customer));

    it('need their own token, a live session and an active account', async () => {
      await rejects(context(StoreThings, 'mine', {}), ErrorCode.UNAUTHENTICATED);
      // A staff cookie is no customer session.
      await rejects(context(StoreThings, 'mine', signedIn()), ErrorCode.UNAUTHENTICATED);

      const ctx = context(StoreThings, 'mine', asCustomer);
      await guard.canActivate(ctx);
      expect(verify).toHaveBeenLastCalledWith('token', 'customer');
      expect(customerOf(ctx)).toEqual({ id: 'customer-1', sessionId: 'sess-1' });
      expect(clsSet).toHaveBeenCalledWith('actor', { type: 'CUSTOMER', id: 'customer-1' });

      isActive.mockResolvedValueOnce(false);
      await rejects(context(StoreThings, 'mine', asCustomer), ErrorCode.SESSION_EXPIRED);
      exists.mockResolvedValueOnce(false);
      await rejects(context(StoreThings, 'mine', asCustomer), ErrorCode.SESSION_EXPIRED);
    });

    it('are recognised on routes that guests may use too', async () => {
      const guest = context(StoreThings, 'either', {});
      await expect(guard.canActivate(guest)).resolves.toBe(true);
      expect(customerOf(guest)).toBeUndefined();

      const known = context(StoreThings, 'either', asCustomer);
      await guard.canActivate(known);
      expect(customerOf(known)).toMatchObject({ id: 'customer-1' });

      exists.mockResolvedValueOnce(false);
      const expired = context(StoreThings, 'either', asCustomer);
      await expect(guard.canActivate(expired)).resolves.toBe(true);
      expect(customerOf(expired)).toBeUndefined();
    });

    it('are asked to refresh where a guest would see something else', async () => {
      const guest = context(StoreThings, 'current', {});
      await expect(guard.canActivate(guest)).resolves.toBe(true);
      verify.mockReturnValueOnce(null);
      await rejects(context(StoreThings, 'current', asCustomer), ErrorCode.SESSION_EXPIRED);
    });
  });

  describe('CSRF', () => {
    it('accepts the CSRF cookie of either session', async () => {
      const ctx = (header: string) =>
        context(AdminThings, 'staffRoute', {
          ...signedIn({
            method: 'POST',
            headers: { [CSRF_HEADER]: header },
            cookies: { [CSRF_COOKIE]: 'staff-csrf', [CUSTOMER_CSRF_COOKIE]: 'customer-csrf' },
          }),
        });
      await expect(guard.canActivate(ctx('staff-csrf'))).resolves.toBe(true);
      await expect(guard.canActivate(ctx('customer-csrf'))).resolves.toBe(true);
      await rejects(ctx('other'), ErrorCode.CSRF_TOKEN_INVALID);
    });

    const post = (headers: Record<string, string>, cookies: Record<string, string>) =>
      context(AdminThings, 'staffRoute', signedIn({ method: 'POST', headers, cookies }));

    it('requires the header to match the cookie on mutating requests with auth cookies', async () => {
      await rejects(post({}, {}), ErrorCode.CSRF_TOKEN_INVALID);
      await rejects(post({ [CSRF_HEADER]: 'abc' }, {}), ErrorCode.CSRF_TOKEN_INVALID);
      await rejects(
        post({ [CSRF_HEADER]: 'abc' }, { [CSRF_COOKIE]: 'abd' }),
        ErrorCode.CSRF_TOKEN_INVALID,
      );
      await rejects(
        post({ [CSRF_HEADER]: 'ab' }, { [CSRF_COOKIE]: 'abc' }),
        ErrorCode.CSRF_TOKEN_INVALID,
      );
      await expect(
        guard.canActivate(post({ [CSRF_HEADER]: 'abc' }, { [CSRF_COOKIE]: 'abc' })),
      ).resolves.toBe(true);
    });

    it('checks before authentication, and also when only the refresh cookie is sent', async () => {
      const ctx = context(StoreThings, 'open', {
        method: 'DELETE',
        cookies: { [StaffCookie.REFRESH]: 'r' },
      });
      await rejects(ctx, ErrorCode.CSRF_TOKEN_INVALID);
      expect(verify).not.toHaveBeenCalled();
    });

    it('skips safe methods and cookie-less requests', async () => {
      await expect(
        guard.canActivate(context(StoreThings, 'open', { method: 'POST' })),
      ).resolves.toBe(true);
      await expect(
        guard.canActivate(context(AdminThings, 'staffRoute', signedIn({ method: 'GET' }))),
      ).resolves.toBe(true);
    });
  });
});
