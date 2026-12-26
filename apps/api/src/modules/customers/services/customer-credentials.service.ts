import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as Sentry from '@sentry/nestjs';
import { CustomerAuthRules } from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { Audience } from '../../../core/auth/auth.constants';
import { SessionStore } from '../../../core/auth/session.store';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { Customer } from '../entities/customer.entity';

/**
 * Passwords and lockout counters of customers. The counters are written directly (not
 * audited as changes; sign-ins are audited as `auth.*`). A new password ends every session.
 */
@Injectable()
export class CustomerCredentialsService {
  private readonly logger = new Logger(CustomerCredentialsService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly sessions: SessionStore,
  ) {}

  /**
   * Counts a wrong password atomically. Returns when the lock ends if this one locked the
   * account; the count then restarts, so the next lock needs a full set of failures.
   */
  async recordFailedLogin(id: string): Promise<Date | null> {
    const [rows] = (await this.dataSource.query(
      `UPDATE customers
          SET failed_login_count = CASE WHEN failed_login_count + 1 >= $2 THEN 0 ELSE failed_login_count + 1 END,
              locked_until = CASE WHEN failed_login_count + 1 >= $2
                                  THEN now() + make_interval(mins => $3) ELSE locked_until END
        WHERE id = $1
    RETURNING locked_until, (failed_login_count = 0) AS locked_now`,
      [id, CustomerAuthRules.MAX_FAILED_LOGINS, CustomerAuthRules.LOCKOUT_MINUTES],
    )) as [{ locked_until: Date | null; locked_now: boolean }[], number];
    return rows[0]?.locked_now ? rows[0].locked_until : null;
  }

  /** Clears the lockout counter and stamps the sign-in; optionally stores an upgraded hash. */
  async recordSuccessfulLogin(id: string, rehashed?: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE customers
          SET failed_login_count = 0, locked_until = NULL, last_login_at = now(),
              password_hash = COALESCE($2, password_hash)
        WHERE id = $1`,
      [id, rehashed ?? null],
    );
  }

  async setPassword(id: string, passwordHash: string): Promise<void> {
    await this.tx.run(async ({ manager }) => {
      const customer = await manager.findOne(Customer, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!customer) throw DomainError.notFound('Account not found');
      customer.passwordHash = passwordHash;
      customer.failedLoginCount = 0;
      customer.lockedUntil = null;
      await manager.save(customer);
    });
    try {
      await this.sessions.revokeAll(Audience.CUSTOMER, id);
    } catch (err) {
      this.logger.error({ err, customerId: id }, 'Session revocation failed');
      Sentry.captureException(err);
    }
  }
}
