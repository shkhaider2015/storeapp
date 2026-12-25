import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import {
  AuditActorType,
  ErrorCode,
  maskEmail,
  type Permission,
  StaffAuthRules,
  StaffUserStatus,
} from '@storeapp/shared';
import { ClsService } from 'nestjs-cls';
import { AuditService } from '../../../core/audit/audit.service';
import { AccessTokenService } from '../../../core/auth/access-token.service';
import { Audience } from '../../../core/auth/auth.constants';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import {
  hashPassword,
  needsRehash,
  simulatePasswordCheck,
  verifyPassword,
} from '../../../core/auth/password';
import { SessionStore } from '../../../core/auth/session.store';
import { type StaffAccess, StaffAccessService } from '../../../core/auth/staff-access.service';
import { type RequestContextStore } from '../../../core/context/request-context';
import { DomainError } from '../../../core/http/domain-error';
import { StaffEmailTemplate } from '../../../i18n/staff-emails';
import { EmailService } from '../../email/services/email.service';
import { StaffInvitedEvent, StaffLinkRequestedEvent } from '../../staff/events/staff.events';
import { StaffCredentialsService } from '../../staff/services/staff-credentials.service';
import { StaffService, type StaffUserView } from '../../staff/services/staff.service';
import { AuthTokenPurpose, AuthTokenSubject } from '../entities/auth-token.entity';
import { LinkTokenService } from './link-token.service';

const SESSION_TTL_MS = StaffAuthRules.SESSION_HOURS * 3_600_000;
const INVITE_TTL_MS = StaffAuthRules.INVITE_LINK_HOURS * 3_600_000;
const RESET_TTL_MS = StaffAuthRules.PASSWORD_RESET_LINK_MINUTES * 60_000;

export interface IssuedSession {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: Date;
  sessionExpiresAt: Date;
}

export interface StaffProfile extends StaffUserView {
  permissions: Permission[];
}

type LoginFailure = 'UNKNOWN_EMAIL' | 'LOCKED' | 'BAD_PASSWORD' | 'INVITE_PENDING' | 'DEACTIVATED';

/**
 * Staff sign-in, sessions and passwords (docs/01-architecture.md §5, docs/05-api.md).
 * Every sign-in, failed sign-in, lockout and sign-out is audited. Wrong passwords count
 * towards a lockout; the answer never reveals whether an email exists or why a sign-in
 * failed, except for a locked account.
 */
@Injectable()
export class StaffAuthService {
  private readonly logger = new Logger(StaffAuthService.name);

  constructor(
    private readonly credentials: StaffCredentialsService,
    private readonly staff: StaffService,
    private readonly sessions: SessionStore,
    private readonly tokens: AccessTokenService,
    private readonly access: StaffAccessService,
    private readonly linkTokens: LinkTokenService,
    private readonly email: EmailService,
    private readonly audit: AuditService,
    private readonly cls: ClsService<RequestContextStore>,
  ) {}

  async login(
    email: string,
    password: string,
  ): Promise<{ session: IssuedSession; profile: StaffProfile }> {
    const user = await this.credentials.findForLogin(email);
    if (!user) {
      await simulatePasswordCheck(password);
      await this.auditFailure(email, null, 'UNKNOWN_EMAIL');
      throw invalidCredentials();
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.auditFailure(email, user.id, 'LOCKED');
      throw accountLocked(user.lockedUntil);
    }
    if (!(await verifyPassword(password, user.passwordHash))) {
      const result = await this.credentials.recordFailedLogin(user.id);
      await this.auditFailure(email, user.id, 'BAD_PASSWORD');
      if (result.lockedNow) {
        await this.audit.record({
          action: 'auth.locked',
          entityType: 'staff_user',
          entityId: user.id,
          metadata: { lockedUntil: result.lockedUntil, minutes: StaffAuthRules.LOCKOUT_MINUTES },
        });
        throw accountLocked(result.lockedUntil);
      }
      throw invalidCredentials();
    }
    if (user.status !== StaffUserStatus.ACTIVE) {
      const reason = user.status === StaffUserStatus.INVITED ? 'INVITE_PENDING' : 'DEACTIVATED';
      await this.auditFailure(email, user.id, reason);
      throw invalidCredentials();
    }

    const rehashed = needsRehash(user.passwordHash!) ? await hashPassword(password) : undefined;
    await this.credentials.recordSuccessfulLogin(user.id, rehashed);
    const session = await this.issueSession(user.id);
    await this.audit.record({
      action: 'auth.login',
      entityType: 'staff_user',
      entityId: user.id,
      actor: { type: AuditActorType.STAFF, id: user.id, roles: session.access.roles },
    });
    const view = await this.staff.get(user.id);
    return {
      session: session.issued,
      profile: { ...view, permissions: session.access.permissions },
    };
  }

  /** Rotates the refresh token. A replayed (stolen) token ends the whole session. */
  async refresh(refreshToken: string | undefined): Promise<IssuedSession> {
    if (!refreshToken) throw sessionExpired();
    const result = await this.sessions.rotate(refreshToken);
    if (result.status === 'reuse') {
      this.logger.warn({ staffUserId: result.userId }, 'Refresh token reuse: session revoked');
      await this.audit.record({
        action: 'auth.refresh_reuse',
        entityType: 'staff_user',
        entityId: result.userId,
        metadata: { sessionId: result.sessionId },
        actor: { type: AuditActorType.STAFF, id: result.userId },
      });
      throw sessionExpired();
    }
    if (result.status !== 'ok') throw sessionExpired();

    const access = await this.access.get(result.userId);
    if (!access || access.status !== StaffUserStatus.ACTIVE) {
      await this.sessions.revoke(Audience.STAFF, result.userId, result.sessionId);
      throw sessionExpired();
    }
    const signed = this.tokens.sign({
      sub: result.userId,
      aud: Audience.STAFF,
      sid: result.sessionId,
      pv: access.permsVersion,
    });
    return {
      accessToken: signed.token,
      refreshToken: result.refreshToken,
      accessExpiresAt: signed.expiresAt,
      sessionExpiresAt: result.expiresAt,
    };
  }

  /** Ends the session of the refresh token (or, failing that, of the access token). */
  async logout(refreshToken: string | undefined, accessToken: string | undefined): Promise<void> {
    let found = refreshToken ? await this.sessions.find(refreshToken) : null;
    if (!found && accessToken) {
      const claims = this.tokens.verify(accessToken, Audience.STAFF);
      if (claims) found = { sessionId: claims.sid, userId: claims.sub };
    }
    if (!found) return;
    await this.sessions.revoke(Audience.STAFF, found.userId, found.sessionId);
    await this.audit.record({
      action: 'auth.logout',
      entityType: 'staff_user',
      entityId: found.userId,
      actor: { type: AuditActorType.STAFF, id: found.userId },
    });
  }

  async profile(staff: AuthenticatedStaff): Promise<StaffProfile> {
    const view = await this.staff.get(staff.id);
    return { ...view, permissions: staff.permissions };
  }

  /** Replaces the password, ends every other session and returns a new one for this browser. */
  async changePassword(
    staff: AuthenticatedStaff,
    currentPassword: string,
    newPassword: string,
  ): Promise<IssuedSession> {
    const user = await this.credentials.findById(staff.id);
    if (!user || !(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new DomainError(
        ErrorCode.INVALID_CREDENTIALS,
        'The current password is not correct',
        HttpStatus.BAD_REQUEST,
        [{ field: 'currentPassword', message: 'Not correct' }],
      );
    }
    if (currentPassword === newPassword) {
      throw new DomainError(
        ErrorCode.PASSWORD_REUSED,
        'Choose a password different from the current one',
        HttpStatus.BAD_REQUEST,
        [{ field: 'newPassword', message: 'Same as the current password' }],
      );
    }
    await this.credentials.setPassword(staff.id, await hashPassword(newPassword), 'change');
    return (await this.issueSession(staff.id)).issued;
  }

  /** Always succeeds; only an active account gets an email. */
  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.credentials.findForLogin(email);
    if (!user || user.status !== StaffUserStatus.ACTIVE) return;
    await this.sendLink(user.id, StaffEmailTemplate.PASSWORD_RESET);
    await this.audit.record({
      action: 'auth.password_reset_requested',
      entityType: 'staff_user',
      entityId: user.id,
    });
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    await this.setPasswordWithLink(token, newPassword, AuthTokenPurpose.PASSWORD_RESET);
  }

  async acceptInvite(token: string, newPassword: string): Promise<void> {
    await this.setPasswordWithLink(token, newPassword, AuthTokenPurpose.STAFF_INVITE);
  }

  @OnEvent(StaffInvitedEvent.NAME)
  async onInvited(event: StaffInvitedEvent): Promise<void> {
    await this.sendLink(event.staffUserId, StaffEmailTemplate.INVITE);
  }

  @OnEvent(StaffLinkRequestedEvent.NAME)
  async onLinkRequested(event: StaffLinkRequestedEvent): Promise<void> {
    const contact = await this.staff.findContact(event.staffUserId);
    if (!contact || contact.status === StaffUserStatus.DEACTIVATED) return;
    await this.sendLink(
      contact.id,
      contact.status === StaffUserStatus.INVITED
        ? StaffEmailTemplate.INVITE
        : StaffEmailTemplate.PASSWORD_RESET,
    );
  }

  // --- helpers ---

  private async issueSession(
    userId: string,
  ): Promise<{ issued: IssuedSession; access: StaffAccess }> {
    const access = await this.access.get(userId);
    if (!access) throw sessionExpired();
    const session = await this.sessions.create(Audience.STAFF, userId, SESSION_TTL_MS);
    const signed = this.tokens.sign({
      sub: userId,
      aud: Audience.STAFF,
      sid: session.sessionId,
      pv: access.permsVersion,
    });
    return {
      issued: {
        accessToken: signed.token,
        refreshToken: session.refreshToken,
        accessExpiresAt: signed.expiresAt,
        sessionExpiresAt: session.expiresAt,
      },
      access,
    };
  }

  private async setPasswordWithLink(
    token: string,
    newPassword: string,
    purpose: AuthTokenPurpose,
  ): Promise<void> {
    // Hash first, so a failure here never burns the single-use link.
    const hash = await hashPassword(newPassword);
    const staffUserId = await this.linkTokens.consume(token, AuthTokenSubject.STAFF, purpose);
    if (!staffUserId) throw linkInvalid();
    // Whoever holds the emailed link acts as that staff user.
    this.cls.set('actor', { type: AuditActorType.STAFF, id: staffUserId });
    await this.credentials.setPassword(
      staffUserId,
      hash,
      purpose === AuthTokenPurpose.STAFF_INVITE ? 'invite' : 'reset',
    );
  }

  private async sendLink(staffUserId: string, template: StaffEmailTemplate): Promise<void> {
    const invite = template === StaffEmailTemplate.INVITE;
    const token = await this.linkTokens.issue({
      subjectType: AuthTokenSubject.STAFF,
      subjectId: staffUserId,
      purpose: invite ? AuthTokenPurpose.STAFF_INVITE : AuthTokenPurpose.PASSWORD_RESET,
      ttlMs: invite ? INVITE_TTL_MS : RESET_TTL_MS,
    });
    await this.email.sendStaffEmail({ template, staffUserId, token });
  }

  private async auditFailure(email: string, staffUserId: string | null, reason: LoginFailure) {
    await this.audit.record({
      action: 'auth.login_failed',
      entityType: staffUserId ? 'staff_user' : null,
      entityId: staffUserId,
      metadata: { reason, email: maskEmail(email.trim().toLowerCase()) },
    });
  }
}

function invalidCredentials(): DomainError {
  return new DomainError(
    ErrorCode.INVALID_CREDENTIALS,
    'The email or password is not correct',
    HttpStatus.UNAUTHORIZED,
  );
}

function accountLocked(until: Date | null): DomainError {
  return new DomainError(
    ErrorCode.ACCOUNT_LOCKED,
    'Too many wrong passwords. Try again later or reset your password.',
    HttpStatus.LOCKED,
    until ? [{ field: 'lockedUntil', message: until.toISOString() }] : undefined,
  );
}

function sessionExpired(): DomainError {
  return new DomainError(
    ErrorCode.SESSION_EXPIRED,
    'Your session has ended. Sign in again.',
    HttpStatus.UNAUTHORIZED,
  );
}

function linkInvalid(): DomainError {
  return new DomainError(
    ErrorCode.LINK_INVALID,
    'This link is invalid or has expired',
    HttpStatus.BAD_REQUEST,
  );
}
