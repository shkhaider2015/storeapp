import { type CouponPaymentRestriction, type CouponScope, type CouponType } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { StaffUser } from '../../staff/entities/staff-user.entity';

/**
 * A coupon (docs/02-data-model.md §14). `code` and `type` never change, so redemptions keep
 * their meaning. `times_used` counts ACTIVE redemptions and is not an edit, so it is left
 * out of the audit log.
 */
@Entity('coupons')
@Audited({ entityType: 'coupon', exclude: ['timesUsed', 'createdBy', 'updatedBy'] })
@Index('uq_coupons_code', ['code'], { unique: true, where: '"deleted_at" IS NULL' })
@Index('ix_coupons_created_at', ['createdAt'])
@Index('ix_coupons_created_by', ['createdBy'])
@Index('ix_coupons_updated_by', ['updatedBy'])
@Check('ck_coupons_type', `"type" IN ('PERCENTAGE', 'FIXED', 'FREE_SHIPPING')`)
@Check('ck_coupons_scope', `"scope" IN ('ALL', 'CATEGORIES', 'PRODUCTS')`)
@Check('ck_coupons_payment_method', `"payment_method_restriction" IN ('ANY', 'ONLINE', 'COD')`)
@Check(
  'ck_coupons_value',
  `CASE "type" WHEN 'PERCENTAGE' THEN "value" BETWEEN 1 AND 10000 WHEN 'FIXED' THEN "value" > 0 ELSE "value" = 0 END`,
)
@Check(
  'ck_coupons_max_discount',
  `"max_discount" IS NULL OR ("type" = 'PERCENTAGE' AND "max_discount" > 0)`,
)
@Check('ck_coupons_min_order_value', `"min_order_value" > 0`)
@Check('ck_coupons_dates', `"ends_at" > "starts_at"`)
@Check('ck_coupons_usage_limits', `"usage_limit_total" > 0 AND "usage_limit_per_customer" > 0`)
@Check('ck_coupons_times_used', `"times_used" >= 0`)
export class Coupon {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_coupons' })
  id!: string;

  /** In upper case (`normalizeCouponCode`). */
  @Column({ type: 'citext' })
  code!: string;

  /** For staff only. */
  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ type: 'text' })
  type!: CouponType;

  /** Basis points, paisa or 0, by `type`. */
  @Column({ type: 'bigint', transformer: bigintNumber })
  value!: number;

  @Column({ name: 'max_discount', type: 'bigint', nullable: true, transformer: bigintNumber })
  maxDiscount!: number | null;

  @Column({ name: 'min_order_value', type: 'bigint', nullable: true, transformer: bigintNumber })
  minOrderValue!: number | null;

  @Column({ name: 'starts_at', type: 'timestamptz', nullable: true })
  startsAt!: Date | null;

  /** The first moment it no longer works. */
  @Column({ name: 'ends_at', type: 'timestamptz', nullable: true })
  endsAt!: Date | null;

  @Column({ name: 'usage_limit_total', type: 'integer', nullable: true })
  usageLimitTotal!: number | null;

  @Column({ name: 'usage_limit_per_customer', type: 'integer', nullable: true })
  usageLimitPerCustomer!: number | null;

  @Column({ name: 'times_used', type: 'integer', default: 0 })
  timesUsed!: number;

  @Column({ type: 'text' })
  scope!: CouponScope;

  /** Leaves out variants with a compare-at price. */
  @Column({ name: 'exclude_sale_items', type: 'boolean', default: false })
  excludeSaleItems!: boolean;

  @Column({ name: 'payment_method_restriction', type: 'text', default: 'ANY' })
  paymentMethodRestriction!: CouponPaymentRestriction;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'fk_coupons_created_by' })
  creator?: StaffUser | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by', foreignKeyConstraintName: 'fk_coupons_updated_by' })
  updater?: StaffUser | null;

  @VersionColumn()
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  deletedAt!: Date | null;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
