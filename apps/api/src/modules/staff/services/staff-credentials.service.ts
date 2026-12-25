import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as Sentry from '@sentry/nestjs';
import {
  ActorType,
  ErrorCode,
  StaffAuthRules,
  StaffUserStatus,
  StatusEntityType,
  staffUserMachine,
} from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { Audience } from '../../../core/auth/auth.constants';
import { SessionStore } from '../../../core/auth/session.store';
import { StaffAccessService } from '../../../core/auth/staff-access.service';
import { DomainError } from '../../../core/http/domain-error';
import { StateMachineService } from '../../../core/state-machine/state-machine.service';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { StaffUser } from '../entities/staff-user.entity';

export type LoginCandidate = Pick<
  StaffUser,
  'id' | 'status' | 'passwordHash' | 'lockedUntil' | 'passwordChangeRequired'
>;

export interface FailedLoginResult {
  /** True when this failure locked the account. */
  lockedNow: boolean;
  lockedUntil: Date | null;
  failedLoginCount: number;
}

/** How a new password arrives: invite acceptance, reset link, or a signed-in change. */
export type PasswordSetReason = 'invite' | 'reset' | 'change';

/**
 * Credentials of staff accounts, used by the auth module: lookups for sign-in, lockout
 * counters and setting passwords. Lockout counters are plain counters written with
 * conditional updates (not audited as entity changes; sign-ins are audited as `auth.*`
 * actions). A new password always ends every session and bumps perms_version.
 */
@Injectable()
export class StaffCredentialsService {
  private readonly logger = new Logger(StaffCredentialsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly stateMachine: StateMachineService,
    private readonly sessions: SessionStore,
    private readonly access: StaffAccessService,
  ) {}

  findForLogin(email: string): Promise<LoginCandidate | null> {
    return this.dataSource.manager.findOne(StaffUser, {
      where: { email: email.trim().toLowerCase() },
      select: {
        id: true,
        status: true,
        passwordHash: true,
        lockedUntil: true,
        passwordChangeRequired: true,
      },
    });
  }

  findById(id: string): Promise<LoginCandidate | null> {
    return this.dataSource.manager.findOne(StaffUser, {
      where: { id },
      select: {
        id: true,
        status: true,
        passwordHash: true,
        lockedUntil: true,
        passwordChangeRequired: true,
      },
    });
  }

  /**
   * Counts a wrong password atomically. Reaching the limit locks the account for
   * LOCKOUT_MINUTES and restarts the count, so the next lock needs a full set of failures.
   */
  async recordFailedLogin(id: string): Promise<FailedLoginResult> {
    const [rows] = (await this.dataSource.query(
      `UPDATE staff_users
          SET failed_login_count = CASE WHEN failed_login_count + 1 >= $2 THEN 0 ELSE failed_login_count + 1 END,
              locked_until = CASE WHEN failed_login_count + 1 >= $2
                                  THEN now() + make_interval(mins => $3) ELSE locked_until END
        WHERE id = $1
    RETURNING failed_login_count, locked_until, (failed_login_count = 0) AS locked_now`,
      [id, StaffAuthRules.MAX_FAILED_LOGINS, StaffAuthRules.LOCKOUT_MINUTES],
    )) as [
      { failed_login_count: number; locked_until: Date | null; locked_now: boolean }[],
      number,
    ];
    const row = rows[0];
    return {
      lockedNow: Boolean(row?.locked_now),
      lockedUntil: row?.locked_until ?? null,
      failedLoginCount: row?.failed_login_count ?? 0,
    };
  }

  /** Clears the lockout counter and stamps the sign-in; optionally stores an upgraded hash. */
  async recordSuccessfulLogin(id: string, rehashed?: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE staff_users
          SET failed_login_count = 0, locked_until = NULL, last_login_at = now(),
              password_hash = COALESCE($2, password_hash)
        WHERE id = $1`,
      [id, rehashed ?? null],
    );
  }

  /**
   * Stores a new password hash (audited as a staff_user update; the hash itself is
   * redacted), clears the temporary-password flag and the lockout, activates an invitee,
   * bumps perms_version and ends every session. Returns the new perms_version.
   */
  async setPassword(id: string, passwordHash: string, reason: PasswordSetReason): Promise<number> {
    const permsVersion = await this.tx.run(async (tx) => {
      const user = await tx.manager.findOne(StaffUser, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      const expected = reason === 'invite' ? StaffUserStatus.INVITED : StaffUserStatus.ACTIVE;
      if (!user || user.status !== expected) {
        throw new DomainError(
          ErrorCode.LINK_INVALID,
          'This link is invalid or has expired',
          HttpStatus.BAD_REQUEST,
        );
      }
      user.passwordHash = passwordHash;
      user.passwordChangeRequired = false;
      user.failedLoginCount = 0;
      user.lockedUntil = null;
      await tx.manager.save(user);
      if (reason === 'invite') {
        // The invitee proved who they are with the emailed link, so they are the actor.
        await this.stateMachine.transition(tx, {
          machine: staffUserMachine,
          entityType: StatusEntityType.STAFF_USER,
          target: { table: 'staff_users', id },
          from: user.status,
          event: 'ACCEPT_INVITE',
          actor: { type: ActorType.STAFF, id },
        });
      }
      await this.access.bumpPermsVersion(tx.manager, [id]);
      const [row] = (await tx.manager.query(`SELECT perms_version FROM staff_users WHERE id = $1`, [
        id,
      ])) as { perms_version: number }[];
      return row!.perms_version;
    });

    try {
      await this.sessions.revokeAll(Audience.STAFF, id);
    } catch (err) {
      this.logger.error({ err, staffUserId: id }, 'Session revocation failed');
      Sentry.captureException(err);
    }
    await this.access.refresh([id]);
    return permsVersion;
  }
}
