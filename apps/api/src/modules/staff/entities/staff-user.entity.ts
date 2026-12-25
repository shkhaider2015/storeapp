import { type Locale, type StaffUserStatus } from '@storeapp/shared';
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
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';

/**
 * A staff account (docs/02-data-model.md §6). `status` changes only through the
 * staff-user state machine. Sign-in counters are kept out of audit diffs: sign-ins are
 * audited as `auth.*` actions instead.
 */
@Entity('staff_users')
@Audited({
  entityType: 'staff_user',
  exclude: ['lastLoginAt', 'failedLoginCount', 'lockedUntil', 'permsVersion'],
})
@Index('uq_staff_users_email', ['email'], { unique: true })
@Index('ix_staff_users_status', ['status'])
@Index('ix_staff_users_created_by', ['createdBy'])
@Check('ck_staff_users_status', `"status" IN ('INVITED', 'ACTIVE', 'DEACTIVATED')`)
@Check('ck_staff_users_locale', `"preferred_locale" IN ('en', 'ur')`)
@Check('ck_staff_users_failed_login_count', `"failed_login_count" >= 0`)
@Check('ck_staff_users_active_has_password', `"status" <> 'ACTIVE' OR "password_hash" IS NOT NULL`)
export class StaffUser {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_staff_users' })
  id!: string;

  @Column({ name: 'full_name', type: 'text' })
  fullName!: string;

  @Column({ type: 'citext' })
  email!: string;

  @Column({ name: 'phone_e164', type: 'text', nullable: true })
  phoneE164!: string | null;

  /** scrypt hash (core/auth/password.ts); null until the invite is accepted. */
  @Column({ name: 'password_hash', type: 'text', nullable: true })
  passwordHash!: string | null;

  @Column({ type: 'text' })
  status!: StaffUserStatus;

  /** Set for temporary passwords (the seeded SUPER_ADMIN): everything but changing it is refused. */
  @Column({ name: 'password_change_required', type: 'boolean', default: false })
  passwordChangeRequired!: boolean;

  /** Bumped on every change to status, roles, role permissions or password; access tokens carry it. */
  @Column({ name: 'perms_version', type: 'integer', default: 1 })
  permsVersion!: number;

  @Column({ name: 'last_login_at', type: 'timestamptz', nullable: true })
  lastLoginAt!: Date | null;

  @Column({ name: 'failed_login_count', type: 'integer', default: 0 })
  failedLoginCount!: number;

  @Column({ name: 'locked_until', type: 'timestamptz', nullable: true })
  lockedUntil!: Date | null;

  @Column({ name: 'preferred_locale', type: 'text', default: 'en' })
  preferredLocale!: Locale;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'fk_staff_users_created_by' })
  creator?: StaffUser | null;

  @VersionColumn()
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
