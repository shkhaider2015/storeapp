import { type CouponRedemptionStatus } from '@storeapp/shared';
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
} from 'typeorm';
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { Customer } from '../../customers/entities/customer.entity';
import { Order } from '../../orders/entities/order.entity';
import { Coupon } from './coupon.entity';

/**
 * One use of a coupon, written when an order is placed. Never deleted: a use that no longer
 * counts is REVERSED.
 */
@Entity('coupon_redemptions')
@Index('uq_coupon_redemptions_order', ['orderId'], { unique: true })
@Index('ix_coupon_redemptions_coupon', ['couponId', 'createdAt'])
@Index('ix_coupon_redemptions_customer', ['customerId', 'couponId'])
@Index('ix_coupon_redemptions_phone', ['phoneE164', 'couponId'])
@Check('ck_coupon_redemptions_status', `"status" IN ('ACTIVE', 'REVERSED')`)
@Check('ck_coupon_redemptions_reversed', `("status" = 'REVERSED') = ("reversed_at" IS NOT NULL)`)
@Check('ck_coupon_redemptions_amount', `"discount_amount" >= 0`)
export class CouponRedemption {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_coupon_redemptions' })
  id!: string;

  @Column({ name: 'coupon_id', type: 'uuid' })
  couponId!: string;

  @ManyToOne(() => Coupon, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'coupon_id', foreignKeyConstraintName: 'fk_coupon_redemptions_coupon' })
  coupon?: Coupon;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_coupon_redemptions_order' })
  order?: Order;

  /** Null for a guest. */
  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId!: string | null;

  @ManyToOne(() => Customer, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'customer_id', foreignKeyConstraintName: 'fk_coupon_redemptions_customer' })
  customer?: Customer | null;

  /** Of the order: the limit per customer counts guests by it. */
  @Column({ name: 'phone_e164', type: 'text' })
  phoneE164!: string;

  /** Paisa: off the items, or the delivery fee a FREE_SHIPPING coupon saved. */
  @Column({ name: 'discount_amount', type: 'bigint', transformer: bigintNumber })
  discountAmount!: number;

  @Column({ type: 'text', default: 'ACTIVE' })
  status!: CouponRedemptionStatus;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @Column({ name: 'reversed_at', type: 'timestamptz', nullable: true })
  reversedAt!: Date | null;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
