import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import {
  AuditActorType,
  ErrorCode,
  hasAllPermissions,
  hasAnyPermission,
  StaffUserStatus,
} from '@storeapp/shared';
import type { Request } from 'express';
import { ClsService } from 'nestjs-cls';
import { type RequestContextStore } from '../context/request-context';
import { DomainError } from '../http/domain-error';
import { AccessTokenService } from './access-token.service';
import { Audience, StaffCookie } from './auth.constants';
import { ALLOW_PASSWORD_CHANGE_REQUIRED, AUTH_POLICY, type AuthPolicy } from './auth.decorators';
import { type AuthenticatedStaff } from './authenticated-staff';
import { assertCsrf } from './csrf';
import { SessionStore } from './session.store';
import { StaffAccessService } from './staff-access.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isAdminController(target: object): boolean {
  const path = Reflect.getMetadata(PATH_METADATA, target) as string | string[] | undefined;
  const paths = Array.isArray(path) ? path : [path ?? ''];
  return paths.some((p) => /^\/?admin(\/|$)/.test(p));
}

/**
 * Global authentication and authorization (CLAUDE.md rule 11).
 *
 * - Mutating requests that carry an auth cookie must send `X-CSRF-Token` matching the
 *   CSRF cookie (double submit).
 * - Routes with @StaffOnly / @RequirePermissions / @RequireAnyPermission need a valid
 *   staff access token whose session still exists and whose perms_version matches the
 *   user's current one, so revocation is immediate.
 * - Admin controllers fail closed: a route under /admin without a staff policy is refused.
 * - Everything else (store, health, webhooks) is public unless it says otherwise.
 */
@Injectable()
export class StaffAuthGuard implements CanActivate {
  private readonly logger = new Logger(StaffAuthGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: AccessTokenService,
    private readonly sessions: SessionStore,
    private readonly access: StaffAccessService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<Request>();
    const targets = [context.getHandler(), context.getClass()];
    const policy = this.reflector.getAllAndOverride<AuthPolicy | undefined>(AUTH_POLICY, targets);
    const admin = isAdminController(context.getClass());

    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    if (
      !SAFE_METHODS.has(req.method) &&
      (cookies[StaffCookie.ACCESS] || cookies[StaffCookie.REFRESH])
    ) {
      assertCsrf(req);
    }

    if (!policy || policy.kind === 'public') {
      if (!admin) return true;
      // A developer error: never let an admin route through without a permission check.
      this.logger.error({ path: req.route?.path as unknown }, 'Admin route without a staff policy');
      throw new DomainError(ErrorCode.FORBIDDEN, 'Not allowed', HttpStatus.FORBIDDEN);
    }

    const staff = await this.authenticate(cookies[StaffCookie.ACCESS]);
    req.staff = staff;
    this.cls.set('actor', { type: AuditActorType.STAFF, id: staff.id, roles: staff.roles });

    const allowPending = this.reflector.getAllAndOverride<boolean | undefined>(
      ALLOW_PASSWORD_CHANGE_REQUIRED,
      targets,
    );
    if (staff.passwordChangeRequired && !allowPending) {
      throw new DomainError(
        ErrorCode.PASSWORD_CHANGE_REQUIRED,
        'Change your temporary password to continue',
        HttpStatus.FORBIDDEN,
      );
    }

    const allowed =
      policy.kind === 'staff' ||
      (policy.kind === 'permissions' && hasAllPermissions(staff.permissions, policy.all)) ||
      (policy.kind === 'anyPermission' && hasAnyPermission(staff.permissions, policy.any));
    if (!allowed) {
      throw new DomainError(
        ErrorCode.FORBIDDEN,
        'You do not have permission to do this',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }

  /** The staff user behind an access token, or 401. Also used by the production Swagger gate. */
  async authenticate(token: string | undefined): Promise<AuthenticatedStaff> {
    if (!token) {
      throw new DomainError(
        ErrorCode.UNAUTHENTICATED,
        'Sign in to continue',
        HttpStatus.UNAUTHORIZED,
      );
    }
    const claims = this.tokens.verify(token, Audience.STAFF);
    if (!claims) throw sessionExpired();

    let sessionAlive: boolean;
    let access: Awaited<ReturnType<StaffAccessService['get']>>;
    try {
      [sessionAlive, access] = await Promise.all([
        this.sessions.exists(claims.sid),
        this.access.get(claims.sub, claims.pv),
      ]);
    } catch (err) {
      // Sessions live in Redis: without it no request can be authorized.
      this.logger.error({ err }, 'Session check failed');
      throw new DomainError(
        ErrorCode.SERVICE_UNAVAILABLE,
        'Sign-in is temporarily unavailable',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    if (
      !sessionAlive ||
      !access ||
      access.status !== StaffUserStatus.ACTIVE ||
      access.permsVersion !== claims.pv
    ) {
      throw sessionExpired();
    }
    return {
      id: claims.sub,
      sessionId: claims.sid,
      roles: access.roles,
      permissions: access.permissions,
      passwordChangeRequired: access.passwordChangeRequired,
    };
  }
}

function sessionExpired(): DomainError {
  return new DomainError(
    ErrorCode.SESSION_EXPIRED,
    'Your session has ended. Sign in again.',
    HttpStatus.UNAUTHORIZED,
  );
}
