import { type CouponType } from '@storeapp/shared';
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
import { Coupon } from '../../coupons/entities/coupon.entity';
import { Order } from './order.entity';

/** Why an order costs less. Manual discounts by staff come with order editing (Phase 12). */
@Entity('order_discounts')
@Index('ix_order_discounts_order', ['orderId'])
@Index('ix_order_discounts_coupon', ['couponId'])
@Check('ck_order_discounts_source', `"source" IN ('COUPON', 'MANUAL_ADMIN')`)
@Check('ck_order_discounts_type', `"type" IN ('PERCENTAGE', 'FIXED', 'FREE_SHIPPING')`)
@Check('ck_order_discounts_amount', `"amount" >= 0`)
@Check('ck_order_discounts_coupon', `"source" <> 'COUPON' OR "coupon_id" IS NOT NULL`)
export class OrderDiscount {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_order_discounts' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_order_discounts_order' })
  order?: Order;

  @Column({ type: 'text' })
  source!: 'COUPON' | 'MANUAL_ADMIN';

  @Column({ name: 'coupon_id', type: 'uuid', nullable: true })
  couponId!: string | null;

  @ManyToOne(() => Coupon, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'coupon_id', foreignKeyConstraintName: 'fk_order_discounts_coupon' })
  coupon?: Coupon | null;

  @Column({ type: 'text', nullable: true })
  code!: string | null;

  @Column({ type: 'text' })
  type!: CouponType;

  /** Paisa: off the items, or the delivery fee it saved (FREE_SHIPPING). */
  @Column({ type: 'bigint', transformer: bigintNumber })
  amount!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
