import { ErrorCode, StaffUserStatus } from '@storeapp/shared';
import { type ClsService } from 'nestjs-cls';
import { type AuditService } from '../../../core/audit/audit.service';
import { type AccessTokenService } from '../../../core/auth/access-token.service';
import { hashPassword } from '../../../core/auth/password';
import { type SessionStore } from '../../../core/auth/session.store';
import { type StaffAccessService } from '../../../core/auth/staff-access.service';
import { type RequestContextStore } from '../../../core/context/request-context';
import { type EmailService } from '../../email/services/email.service';
import { type StaffCredentialsService } from '../../staff/services/staff-credentials.service';
import { type StaffService } from '../../staff/services/staff.service';
import { type LinkTokenService } from './link-token.service';
import { StaffAuthService } from './staff-auth.service';

const PASSWORD = 'unit-test-password';

describe('StaffAuthService', () => {
  let hash: string;
  let credentials: Record<string, jest.Mock>;
  let sessions: Record<string, jest.Mock>;
  let audit: { record: jest.Mock };
  let service: StaffAuthService;

  const user = (overrides: Record<string, unknown> = {}) => ({
    id: 'user-1',
    status: StaffUserStatus.ACTIVE,
    passwordHash: hash,
    lockedUntil: null,
    ...overrides,
  });
  const actions = () => audit.record.mock.calls.map(([entry]) => entry as Record<string, unknown>);

  beforeAll(async () => {
    hash = await hashPassword(PASSWORD);
  });

  beforeEach(() => {
    credentials = {
      findForLogin: jest.fn().mockResolvedValue(user()),
      recordFailedLogin: jest
        .fn()
        .mockResolvedValue({ lockedNow: false, lockedUntil: null, failedLoginCount: 1 }),
      recordSuccessfulLogin: jest.fn().mockResolvedValue(undefined),
    };
    sessions = {
      create: jest.fn().mockResolvedValue({
        sessionId: 'sess-1',
        refreshToken: 'refresh',
        expiresAt: new Date(),
      }),
      rotate: jest.fn(),
      revoke: jest.fn(),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    service = new StaffAuthService(
      credentials as unknown as StaffCredentialsService,
      { get: jest.fn().mockResolvedValue({ id: 'user-1' }) } as unknown as StaffService,
      sessions as unknown as SessionStore,
      {
        sign: jest.fn().mockReturnValue({ token: 'access', expiresAt: new Date() }),
      } as unknown as AccessTokenService,
      {
        get: jest.fn().mockResolvedValue({
          userId: 'user-1',
          status: StaffUserStatus.ACTIVE,
          permsVersion: 2,
          passwordChangeRequired: false,
          roles: ['ADMIN'],
          permissions: ['orders.view'],
        }),
      } as unknown as StaffAccessService,
      {} as LinkTokenService,
      {} as EmailService,
      audit as unknown as AuditService,
      { set: jest.fn() } as unknown as ClsService<RequestContextStore>,
    );
  });

  describe('login', () => {
    it('signs in and audits auth.login as the staff member', async () => {
      const result = await service.login('Admin@Example.com', PASSWORD);
      expect(result.session).toMatchObject({ accessToken: 'access', refreshToken: 'refresh' });
      expect(result.profile.permissions).toEqual(['orders.view']);
      expect(credentials.recordSuccessfulLogin).toHaveBeenCalledWith('user-1', undefined);
      expect(actions()).toEqual([
        expect.objectContaining({
          action: 'auth.login',
          entityId: 'user-1',
          actor: { type: 'STAFF', id: 'user-1', roles: ['ADMIN'] },
        }),
      ]);
    });

    it.each([
      ['an unknown email', null, 'UNKNOWN_EMAIL', PASSWORD],
      ['a wrong password', {}, 'BAD_PASSWORD', 'wrong-password'],
      ['a pending invite', { status: StaffUserStatus.INVITED }, 'INVITE_PENDING', PASSWORD],
      ['a deactivated account', { status: StaffUserStatus.DEACTIVATED }, 'DEACTIVATED', PASSWORD],
    ])('gives the same answer for %s and audits why', async (_, overrides, reason, password) => {
      credentials.findForLogin!.mockResolvedValue(overrides && user(overrides));
      await expect(service.login('Someone@Example.com', password)).rejects.toMatchObject({
        code: ErrorCode.INVALID_CREDENTIALS,
        status: 401,
      });
      expect(actions()).toEqual([
        expect.objectContaining({
          action: 'auth.login_failed',
          metadata: { reason, email: 's***@example.com' },
        }),
      ]);
      expect(sessions.create).not.toHaveBeenCalled();
    });

    it('counts only wrong passwords towards the lockout', async () => {
      await expect(service.login('a@b.co', 'wrong-password')).rejects.toBeDefined();
      credentials.findForLogin!.mockResolvedValue(user({ status: StaffUserStatus.DEACTIVATED }));
      await expect(service.login('a@b.co', PASSWORD)).rejects.toBeDefined();
      expect(credentials.recordFailedLogin).toHaveBeenCalledTimes(1);
    });

    it('locks the account on the last allowed failure and audits auth.locked', async () => {
      const lockedUntil = new Date(Date.now() + 900_000);
      credentials.recordFailedLogin!.mockResolvedValue({
        lockedNow: true,
        lockedUntil,
        failedLoginCount: 0,
      });
      await expect(service.login('a@b.co', 'wrong-password')).rejects.toMatchObject({
        code: ErrorCode.ACCOUNT_LOCKED,
        status: 423,
      });
      expect(actions().map((a) => a.action)).toEqual(['auth.login_failed', 'auth.locked']);
    });

    it('refuses a locked account without checking the password', async () => {
      credentials.findForLogin!.mockResolvedValue(
        user({ lockedUntil: new Date(Date.now() + 60_000) }),
      );
      await expect(service.login('a@b.co', PASSWORD)).rejects.toMatchObject({
        code: ErrorCode.ACCOUNT_LOCKED,
      });
      expect(credentials.recordFailedLogin).not.toHaveBeenCalled();
      expect(actions()[0]).toMatchObject({ metadata: { reason: 'LOCKED' } });
    });

    it('ignores a lock that has expired', async () => {
      credentials.findForLogin!.mockResolvedValue(user({ lockedUntil: new Date(Date.now() - 1) }));
      await expect(service.login('a@b.co', PASSWORD)).resolves.toBeDefined();
    });
  });

  describe('refresh', () => {
    it('ends the session and audits a replayed token', async () => {
      sessions.rotate!.mockResolvedValue({
        status: 'reuse',
        userId: 'user-1',
        sessionId: 'sess-1',
      });
      await expect(service.refresh('stolen')).rejects.toMatchObject({
        code: ErrorCode.SESSION_EXPIRED,
      });
      expect(actions()).toEqual([
        expect.objectContaining({ action: 'auth.refresh_reuse', entityId: 'user-1' }),
      ]);
    });

    it('refuses a missing or unknown token without auditing', async () => {
      await expect(service.refresh(undefined)).rejects.toMatchObject({
        code: ErrorCode.SESSION_EXPIRED,
      });
      sessions.rotate!.mockResolvedValue({ status: 'invalid' });
      await expect(service.refresh('unknown')).rejects.toMatchObject({
        code: ErrorCode.SESSION_EXPIRED,
      });
      expect(audit.record).not.toHaveBeenCalled();
    });
  });
});
