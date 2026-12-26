import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { PhoneRiskStatus } from '@storeapp/shared';
import { DataSource, type EntityManager } from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';
import { Paginated } from '../../../core/http/paginated';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { PhoneRiskProfile } from '../entities/phone-risk-profile.entity';

export interface PhoneRiskQuery {
  page: number;
  pageSize: number;
  status?: PhoneRiskStatus;
  /** Percent of the finished COD orders. */
  minRefusalPercent?: number;
  phoneE164?: string;
}

const COUNTERS = {
  placed: 'cod_orders',
  cancelled: 'cancelled',
  unreachable: 'unreachable',
} as const;

const FAILED = '(profile.refused + profile.returned_rto)';

/** What we know about paying cash on delivery with a phone number (docs/11-workflows.md §3). */
@Injectable()
export class PhoneRiskService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
  ) {}

  find(
    phoneE164: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<PhoneRiskProfile | null> {
    return manager.findOneBy(PhoneRiskProfile, { phoneE164 });
  }

  async isBlocked(phoneE164: string, manager?: EntityManager): Promise<boolean> {
    return (await this.find(phoneE164, manager))?.status === PhoneRiskStatus.BLOCKED;
  }

  /** Counts a COD order. Counters are not edits, so they are not audited. */
  async count(
    manager: EntityManager,
    phoneE164: string,
    event: keyof typeof COUNTERS,
  ): Promise<void> {
    const column = COUNTERS[event];
    await manager.query(
      `INSERT INTO phone_risk_profiles (id, phone_e164, ${column}) VALUES ($1, $2, 1)
       ON CONFLICT (phone_e164)
       DO UPDATE SET ${column} = phone_risk_profiles.${column} + 1, updated_at = now()`,
      [uuidv7(), phoneE164],
    );
  }

  /** The latest changes first. */
  async list(query: PhoneRiskQuery): Promise<Paginated<PhoneRiskProfile>> {
    const { page, pageSize, status, minRefusalPercent, phoneE164 } = query;
    const profiles = this.dataSource.manager
      .createQueryBuilder(PhoneRiskProfile, 'profile')
      .leftJoinAndSelect('profile.setter', 'setter')
      .orderBy('profile.updatedAt', 'DESC')
      .addOrderBy('profile.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (status) profiles.andWhere('profile.status = :status', { status });
    if (phoneE164) profiles.andWhere('profile.phone_e164 = :phoneE164', { phoneE164 });
    if (minRefusalPercent) {
      profiles.andWhere(
        `${FAILED} > 0 AND ${FAILED} * 100 >= :minRefusalPercent * (profile.delivered + ${FAILED})`,
        { minRefusalPercent },
      );
    }
    const [items, total] = await profiles.getManyAndCount();
    return new Paginated(items, { page, pageSize, total });
  }

  /** Works for a number that has never ordered too. */
  setStatus(
    phoneE164: string,
    status: PhoneRiskStatus,
    reason: string | null,
    actorId: string,
  ): Promise<PhoneRiskProfile> {
    return this.tx.run(async ({ manager }) => {
      await manager.query(
        `INSERT INTO phone_risk_profiles (id, phone_e164) VALUES ($1, $2)
         ON CONFLICT (phone_e164) DO NOTHING`,
        [uuidv7(), phoneE164],
      );
      const profile = await manager.findOneOrFail(PhoneRiskProfile, {
        where: { phoneE164 },
        lock: { mode: 'pessimistic_write' },
      });
      await manager.save(
        Object.assign(profile, {
          status,
          statusReason: reason,
          statusSetBy: actorId,
          statusSetAt: new Date(),
        }),
      );
      return manager.findOneOrFail(PhoneRiskProfile, {
        where: { phoneE164 },
        relations: { setter: true },
      });
    });
  }
}
