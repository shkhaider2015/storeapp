import {
  type Locale,
  maskEmail,
  maskPhone,
  maskText,
  type OrderStatus,
  type PaymentMethod,
  type PaymentStatus,
  type RiskSignal,
} from '@storeapp/shared';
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
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { Coupon } from '../../coupons/entities/coupon.entity';
import { Courier } from '../../couriers/entities/courier.entity';
import { Customer } from '../../customers/entities/customer.entity';
import { City } from '../../geography/entities/city.entity';
import { StaffUser } from '../../staff/entities/staff-user.entity';

const money = { type: 'bigint', transformer: bigintNumber } as const;

/**
 * An order (docs/02-data-model.md §9). Prices, names and the address are copies made when it
 * was placed, changed later only by staff edits. Never deleted. `status` and `payment_status`
 * change only through the state machines; columns of later phases (delivery, returns) come
 * with those phases.
 */
@Entity('orders')
@Audited({
  entityType: 'order',
  // The token opens the public tracking page.
  exclude: ['trackingToken', 'placedIp', 'placedUserAgent', 'riskSignals', 'customerNote'],
  mask: {
    contactName: maskText,
    contactPhoneE164: maskPhone,
    contactEmail: maskEmail,
    shipFullName: maskText,
    shipPhoneE164: maskPhone,
    shipArea: maskText,
    shipAddressLine1: maskText,
    shipAddressLine2: maskText,
    shipLandmark: maskText,
  },
})
@Index('uq_orders_order_number', ['orderNumber'], { unique: true })
@Index('uq_orders_tracking_token', ['trackingToken'], { unique: true })
@Index('ix_orders_status', ['status', 'createdAt'])
@Index('ix_orders_payment_status', ['paymentStatus'])
@Index('ix_orders_customer', ['customerId', 'createdAt'])
@Index('ix_orders_contact_phone', ['contactPhoneE164', 'createdAt'])
@Index('ix_orders_contact_email', ['contactEmail'])
@Index('ix_orders_placed_ip', ['placedIp', 'createdAt'])
@Index('ix_orders_ship_city', ['shipCityId'])
@Index('ix_orders_coupon', ['couponId'])
@Index('ix_orders_created_at', ['createdAt'])
@Index('ix_orders_selected_courier', ['selectedCourierId'])
@Index('ix_orders_confirmed_by', ['confirmedBy'])
@Index('ix_orders_review', ['createdAt'], {
  where: `"requires_manual_review" AND "status" = 'PENDING_CONFIRMATION'`,
})
@Index('ix_orders_reservation', ['reservationExpiresAt'], {
  where: `"status" = 'PENDING_PAYMENT'`,
})
@Check(
  'ck_orders_status',
  `"status" IN ('PENDING_PAYMENT', 'PENDING_CONFIRMATION', 'CONFIRMED', 'PICKING', 'PICKED', 'VERIFYING', 'VERIFIED', 'PACKING', 'READY_FOR_COURIER', 'HANDED_TO_COURIER', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RETURNING', 'RETURNED', 'ON_HOLD', 'CANCELLED', 'LOST')`,
)
@Check(
  'ck_orders_payment_status',
  `"payment_status" IN ('UNPAID', 'FAILED', 'EXPIRED', 'PAID', 'COD_PENDING', 'COLLECTED_BY_COURIER', 'SETTLED', 'VOIDED', 'PARTIALLY_REFUNDED', 'REFUNDED')`,
)
@Check('ck_orders_payment_method', `"payment_method" IN ('ONLINE', 'COD')`)
@Check('ck_orders_locale', `"locale" IN ('en', 'ur')`)
@Check(
  'ck_orders_amounts',
  `"subtotal" >= 0 AND "discount_total" BETWEEN 0 AND "subtotal" AND "shipping_fee" >= 0 AND "cod_fee" >= 0 AND "tax_total" >= 0 AND "paid_total" >= 0 AND "refunded_total" BETWEEN 0 AND "paid_total"`,
)
@Check(
  'ck_orders_total',
  `"total" = "subtotal" - "discount_total" + "shipping_fee" + "cod_fee" + "tax_total"`,
)
@Check('ck_orders_coupon', `("coupon_id" IS NULL) = ("coupon_code" IS NULL)`)
@Check(
  'ck_orders_reservation',
  `"status" <> 'PENDING_PAYMENT' OR "reservation_expires_at" IS NOT NULL`,
)
// One way only: holding sets it before the status changes, resuming clears it after.
@Check('ck_orders_held_from', `"status" <> 'ON_HOLD' OR "held_from_status" IS NOT NULL`)
@Check(
  'ck_orders_held_from_status',
  `"held_from_status" IN ('CONFIRMED', 'PICKING', 'VERIFYING', 'PACKING')`,
)
@Check('ck_orders_shipping_fee_override', `"shipping_fee_override" >= 0`)
export class Order {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_orders' })
  id!: string;

  /** `ORD-2026-000123`, without gaps in a year. */
  @Column({ name: 'order_number', type: 'text' })
  orderNumber!: string;

  /** 32 random bytes; whoever has it sees the masked tracking page. */
  @Column({ name: 'tracking_token', type: 'text' })
  trackingToken!: string;

  /** Null for a guest, until an account proves the same phone or email. */
  @Column({ name: 'customer_id', type: 'uuid', nullable: true })
  customerId!: string | null;

  @ManyToOne(() => Customer, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'customer_id', foreignKeyConstraintName: 'fk_orders_customer' })
  customer?: Customer | null;

  /** Of the checkout: messages and the invoice use it. */
  @Column({ type: 'text' })
  locale!: Locale;

  @Column({ name: 'payment_method', type: 'text' })
  paymentMethod!: PaymentMethod;

  @Column({ type: 'text' })
  status!: OrderStatus;

  @Column({ name: 'payment_status', type: 'text' })
  paymentStatus!: PaymentStatus;

  @Column({ name: 'contact_name', type: 'text' })
  contactName!: string;

  /** Proved with a code before the order was placed. */
  @Column({ name: 'contact_phone_e164', type: 'text' })
  contactPhoneE164!: string;

  @Column({ name: 'contact_email', type: 'citext', nullable: true })
  contactEmail!: string | null;

  @Column({ name: 'ship_full_name', type: 'text' })
  shipFullName!: string;

  @Column({ name: 'ship_phone_e164', type: 'text' })
  shipPhoneE164!: string;

  @Column({ name: 'ship_city_id', type: 'uuid' })
  shipCityId!: string;

  @ManyToOne(() => City, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'ship_city_id', foreignKeyConstraintName: 'fk_orders_ship_city' })
  shipCity?: City;

  @Column({ name: 'ship_city_name_en', type: 'text' })
  shipCityNameEn!: string;

  @Column({ name: 'ship_city_name_ur', type: 'text' })
  shipCityNameUr!: string;

  @Column({ name: 'ship_area', type: 'text', nullable: true })
  shipArea!: string | null;

  @Column({ name: 'ship_address_line1', type: 'text' })
  shipAddressLine1!: string;

  @Column({ name: 'ship_address_line2', type: 'text', nullable: true })
  shipAddressLine2!: string | null;

  @Column({ name: 'ship_landmark', type: 'text', nullable: true })
  shipLandmark!: string | null;

  @Column({ name: 'ship_postal_code', type: 'text', nullable: true })
  shipPostalCode!: string | null;

  @Column({ type: 'char', length: 3 })
  currency!: string;

  /** Items before the discount. All amounts are paisa. */
  @Column({ ...money })
  subtotal!: number;

  @Column({ name: 'discount_total', ...money, default: 0 })
  discountTotal!: number;

  @Column({ name: 'shipping_fee', ...money, default: 0 })
  shippingFee!: number;

  @Column({ name: 'cod_fee', ...money, default: 0 })
  codFee!: number;

  /** 0 for now: prices are final (no GST). */
  @Column({ name: 'tax_total', ...money, default: 0 })
  taxTotal!: number;

  @Column({ ...money })
  total!: number;

  @Column({ name: 'paid_total', ...money, default: 0 })
  paidTotal!: number;

  @Column({ name: 'refunded_total', ...money, default: 0 })
  refundedTotal!: number;

  @Column({ name: 'coupon_id', type: 'uuid', nullable: true })
  couponId!: string | null;

  @ManyToOne(() => Coupon, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'coupon_id', foreignKeyConstraintName: 'fk_orders_coupon' })
  coupon?: Coupon | null;

  @Column({ name: 'coupon_code', type: 'text', nullable: true })
  couponCode!: string | null;

  /** End of the online payment window: then the order is cancelled and the stock released. */
  @Column({ name: 'reservation_expires_at', type: 'timestamptz', nullable: true })
  reservationExpiresAt!: Date | null;

  /** Delivery fee set by staff, before a free-shipping coupon; null = the city's rate. */
  @Column({ name: 'shipping_fee_override', ...money, nullable: true })
  shippingFeeOverride!: number | null;

  /** Chosen when it is confirmed; booked with when it is packed. */
  @Column({ name: 'selected_courier_id', type: 'uuid', nullable: true })
  selectedCourierId!: string | null;

  @ManyToOne(() => Courier, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'selected_courier_id',
    foreignKeyConstraintName: 'fk_orders_selected_courier',
  })
  selectedCourier?: Courier | null;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt!: Date | null;

  @Column({ name: 'confirmed_by', type: 'uuid', nullable: true })
  confirmedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'confirmed_by', foreignKeyConstraintName: 'fk_orders_confirmed_by' })
  confirmer?: StaffUser | null;

  /** While ON_HOLD: the status it was held in. */
  @Column({ name: 'held_from_status', type: 'text', nullable: true })
  heldFromStatus!: OrderStatus | null;

  /** Confirming it needs `orders.confirm_flagged` and a note. */
  @Column({ name: 'requires_manual_review', type: 'boolean', default: false })
  requiresManualReview!: boolean;

  @Column({ name: 'risk_score', type: 'integer', default: 0 })
  riskScore!: number;

  @Column({ name: 'risk_signals', type: 'jsonb', default: () => `'[]'` })
  riskSignals!: RiskSignal[];

  @Column({ name: 'customer_note', type: 'text', nullable: true })
  customerNote!: string | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt!: Date | null;

  @Column({ name: 'cancelled_by_type', type: 'text', nullable: true })
  cancelledByType!: string | null;

  /** The staff user or customer; null for guests and jobs. */
  @Column({ name: 'cancelled_by', type: 'uuid', nullable: true })
  cancelledBy!: string | null;

  @Column({ name: 'cancel_reason_code', type: 'text', nullable: true })
  cancelReasonCode!: string | null;

  @Column({ name: 'cancel_note', type: 'text', nullable: true })
  cancelNote!: string | null;

  /** For the risk rules only. */
  @Column({ name: 'placed_ip', type: 'inet', nullable: true })
  placedIp!: string | null;

  @Column({ name: 'placed_user_agent', type: 'text', nullable: true })
  placedUserAgent!: string | null;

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
