import { type CustomerStatus, type Locale, maskEmail, maskPhone, maskText } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';

/**
 * A customer account (docs/02-data-model.md §6). An email or phone number is stored here
 * once its owner has proved it, with one exception: an account registered by email starts
 * with an unverified email, cannot sign in, and gives way to whoever proves that address.
 * Sign-ins are audited as `auth.*` actions, not as changes to the counters.
 */
@Entity('customers')
@Audited({
  entityType: 'customer',
  exclude: ['lastLoginAt', 'failedLoginCount', 'lockedUntil'],
  mask: { fullName: maskText, email: maskEmail, phoneE164: maskPhone },
})
@Index('uq_customers_email', ['email'], { unique: true, where: '"anonymized_at" IS NULL' })
@Index('uq_customers_phone', ['phoneE164'], { unique: true, where: '"anonymized_at" IS NULL' })
@Index('ix_customers_created_at', ['createdAt'])
@Check('ck_customers_status', `"status" IN ('ACTIVE', 'SUSPENDED', 'DELETED')`)
@Check('ck_customers_locale', `"preferred_locale" IN ('en', 'ur')`)
@Check('ck_customers_failed_login_count', `"failed_login_count" >= 0`)
@Check(
  'ck_customers_identifier',
  `"email" IS NOT NULL OR "phone_e164" IS NOT NULL OR "anonymized_at" IS NOT NULL`,
)
export class Customer {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_customers' })
  id!: string;

  /** Null until given: signing up with a phone code asks for nothing else. */
  @Column({ name: 'full_name', type: 'text', nullable: true })
  fullName!: string | null;

  @Column({ type: 'citext', nullable: true })
  email!: string | null;

  @Column({ name: 'email_verified_at', type: 'timestamptz', nullable: true })
  emailVerifiedAt!: Date | null;

  @Column({ name: 'phone_e164', type: 'text', nullable: true })
  phoneE164!: string | null;

  @Column({ name: 'phone_verified_at', type: 'timestamptz', nullable: true })
  phoneVerifiedAt!: Date | null;

  /** scrypt hash (core/auth/password.ts); null for customers who only use phone codes. */
  @Column({ name: 'password_hash', type: 'text', nullable: true })
  passwordHash!: string | null;

  /** Language of the messages we send them. */
  @Column({ name: 'preferred_locale', type: 'text', default: 'en' })
  preferredLocale!: Locale;

  @Column({ type: 'text', default: 'ACTIVE' })
  status!: CustomerStatus;

  @Column({ name: 'marketing_opt_in', type: 'boolean', default: false })
  marketingOptIn!: boolean;

  @Column({ name: 'failed_login_count', type: 'integer', default: 0 })
  failedLoginCount!: number;

  @Column({ name: 'locked_until', type: 'timestamptz', nullable: true })
  lockedUntil!: Date | null;

  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt!: Date | null;

  /** Set when the account is deleted and its personal data erased. */
  @Column({ name: 'anonymized_at', type: 'timestamptz', nullable: true })
  anonymizedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
