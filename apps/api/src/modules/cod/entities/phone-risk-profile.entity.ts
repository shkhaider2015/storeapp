import { maskPhone, type PhoneRiskStatus } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';
import { StaffUser } from '../../staff/entities/staff-user.entity';

const counter = { type: 'integer', default: 0 } as const;

/**
 * What we know about cash on delivery with one phone number (docs/11-workflows.md §3).
 * Order events move the counters; staff set the status. It has an id of its own because
 * audit logs name the record, and must not name a phone number.
 */
@Entity('phone_risk_profiles')
@Audited({
  entityType: 'phone_risk_profile',
  exclude: [
    'codOrders',
    'delivered',
    'refused',
    'returnedRto',
    'cancelled',
    'unreachable',
    'lastRefusedAt',
  ],
  mask: { phoneE164: maskPhone },
})
@Index('uq_phone_risk_profiles_phone', ['phoneE164'], { unique: true })
@Index('ix_phone_risk_profiles_status', ['status', 'updatedAt'])
@Index('ix_phone_risk_profiles_set_by', ['statusSetBy'])
@Check('ck_phone_risk_profiles_status', `"status" IN ('NORMAL', 'FLAGGED', 'BLOCKED')`)
@Check(
  'ck_phone_risk_profiles_counters',
  `"cod_orders" >= 0 AND "delivered" >= 0 AND "refused" >= 0 AND "returned_rto" >= 0 AND "cancelled" >= 0 AND "unreachable" >= 0`,
)
export class PhoneRiskProfile {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_phone_risk_profiles' })
  id!: string;

  @Column({ name: 'phone_e164', type: 'text' })
  phoneE164!: string;

  /** COD orders placed, or switched to COD. */
  @Column({ name: 'cod_orders', ...counter })
  codOrders!: number;

  @Column({ ...counter })
  delivered!: number;

  /** Refused at the door. */
  @Column({ ...counter })
  refused!: number;

  /** Came back undelivered for another reason. */
  @Column({ name: 'returned_rto', ...counter })
  returnedRto!: number;

  @Column({ ...counter })
  cancelled!: number;

  /** Confirmation calls nobody answered, on any order. */
  @Column({ ...counter })
  unreachable!: number;

  @Column({ name: 'last_refused_at', type: 'timestamptz', nullable: true })
  lastRefusedAt!: Date | null;

  @Column({ type: 'text', default: 'NORMAL' })
  status!: PhoneRiskStatus;

  @Column({ name: 'status_reason', type: 'text', nullable: true })
  statusReason!: string | null;

  @Column({ name: 'status_set_by', type: 'uuid', nullable: true })
  statusSetBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'status_set_by',
    foreignKeyConstraintName: 'fk_phone_risk_profiles_status_set_by',
  })
  setter?: StaffUser | null;

  @Column({ name: 'status_set_at', type: 'timestamptz', nullable: true })
  statusSetAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
