import {
  applyDecorators,
  createParamDecorator,
  type ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { ApiCookieAuth, ApiExtension, ApiSecurity } from '@nestjs/swagger';
import { type Permission } from '@storeapp/shared';
import type { Request } from 'express';
import { type AuthenticatedCustomer } from './authenticated-customer';
import { type AuthenticatedStaff } from './authenticated-staff';

export const AUTH_POLICY = 'auth:policy';
export const ALLOW_PASSWORD_CHANGE_REQUIRED = 'auth:allowPasswordChangeRequired';

/** Swagger security scheme names (core/swagger/setup-swagger.ts). */
export const STAFF_COOKIE_SCHEME = 'staff-cookie';
export const CUSTOMER_COOKIE_SCHEME = 'customer-cookie';
export const CSRF_SCHEME = 'csrf';

export type AuthPolicy =
  | { kind: 'public' }
  /** Any signed-in staff user. */
  | { kind: 'staff' }
  /** Staff holding every listed permission. */
  | { kind: 'permissions'; all: Permission[] }
  /** Staff holding at least one listed permission; the service checks the rest. */
  | { kind: 'anyPermission'; any: Permission[] }
  /** A signed-in customer. */
  | { kind: 'customer' }
  /** Anyone; a valid customer session is recognised. */
  | { kind: 'optionalCustomer'; expired: 'guest' | 'refuse' };

const staffDocs = (permissions: Permission[], mode: 'all' | 'any') =>
  applyDecorators(
    ApiCookieAuth(STAFF_COOKIE_SCHEME),
    ApiSecurity(CSRF_SCHEME),
    ApiExtension('x-permissions', { mode, permissions }),
  );

/** No authentication. Routes under /admin can never be public. */
export const Public = () => SetMetadata<string, AuthPolicy>(AUTH_POLICY, { kind: 'public' });

/** Any signed-in staff user; for staff routes that need no particular permission. */
export const StaffOnly = () =>
  applyDecorators(
    SetMetadata<string, AuthPolicy>(AUTH_POLICY, { kind: 'staff' }),
    staffDocs([], 'all'),
  );

/** Signed-in staff holding every one of `permissions` (CLAUDE.md rule 11). */
export const RequirePermissions = (...permissions: [Permission, ...Permission[]]) =>
  applyDecorators(
    SetMetadata<string, AuthPolicy>(AUTH_POLICY, { kind: 'permissions', all: permissions }),
    staffDocs(permissions, 'all'),
  );

/**
 * Signed-in staff holding at least one of `permissions`. Use when the service decides
 * per field (e.g. operational settings: shipping fields need `shipping.manage`, COD
 * fields `cod.rules`).
 */
export const RequireAnyPermission = (...permissions: [Permission, ...Permission[]]) =>
  applyDecorators(
    SetMetadata<string, AuthPolicy>(AUTH_POLICY, { kind: 'anyPermission', any: permissions }),
    staffDocs(permissions, 'any'),
  );

/** A signed-in customer. The service must still check that they own what they ask for. */
export const CustomerOnly = () =>
  applyDecorators(
    SetMetadata<string, AuthPolicy>(AUTH_POLICY, { kind: 'customer' }),
    ApiCookieAuth(CUSTOMER_COOKIE_SCHEME),
    ApiSecurity(CSRF_SCHEME),
  );

/**
 * Guests and customers; read who it is with @OptionalCustomer(). A customer whose access
 * token has expired counts as a guest, or is refused (401) so that the web app refreshes
 * the session first: for routes where a guest has data of their own, like the cart.
 */
export const CustomerOrGuest = ({ expired = 'guest' }: { expired?: 'guest' | 'refuse' } = {}) =>
  SetMetadata<string, AuthPolicy>(AUTH_POLICY, { kind: 'optionalCustomer', expired });

/** Reachable while the user must still replace a temporary password. */
export const AllowPasswordChangeRequired = () => SetMetadata(ALLOW_PASSWORD_CHANGE_REQUIRED, true);

/** The signed-in staff user (set by AuthGuard). */
export const CurrentStaff = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedStaff => {
    const staff = ctx.switchToHttp().getRequest<Request>().staff;
    if (!staff) throw new Error('CurrentStaff used on a route without staff authentication');
    return staff;
  },
);

/** The signed-in customer (set by AuthGuard on @CustomerOnly routes). */
export const CurrentCustomer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedCustomer => {
    const customer = ctx.switchToHttp().getRequest<Request>().customer;
    if (!customer) throw new Error('CurrentCustomer used on a route without @CustomerOnly');
    return customer;
  },
);

/** The signed-in customer on a @CustomerOrGuest route, or undefined for a guest. */
export const OptionalCustomer = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedCustomer | undefined =>
    ctx.switchToHttp().getRequest<Request>().customer,
);
