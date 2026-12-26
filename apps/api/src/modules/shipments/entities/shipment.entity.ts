import { type ShipmentDirection, type ShipmentStatus } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { Courier } from '../../couriers/entities/courier.entity';
import { Order } from '../../orders/entities/order.entity';
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { ShipmentPackage } from './shipment-package.entity';

const money = { type: 'bigint', transformer: bigintNumber } as const;

/**
 * One booking with a courier (docs/02-data-model.md §12). `status` changes only through the
 * shipment machines. Never deleted: a cancelled booking keeps its row, a new one gets its own.
 * Columns of the handover, tracking and returns come with those phases.
 */
@Entity('shipments')
@Index('uq_shipments_active', ['orderId'], {
  unique: true,
  where: `"direction" = 'FORWARD' AND "status" NOT IN ('CANCELLED', 'BOOKING_FAILED')`,
})
@Index('uq_shipments_tracking', ['courierId', 'trackingNumber'], { unique: true })
@Index('ix_shipments_order', ['orderId', 'createdAt'])
@Index('ix_shipments_status', ['status', 'createdAt'])
@Index('ix_shipments_booked_by', ['bookedBy', 'createdAt'])
@Check('ck_shipments_direction', `"direction" IN ('FORWARD', 'REVERSE')`)
@Check(
  'ck_shipments_status',
  `"status" IN ('PENDING_BOOKING', 'BOOKED', 'BOOKING_FAILED', 'HANDED_OVER', 'PICKED_UP', 'PICKUP_FAILED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'REATTEMPT_REQUESTED', 'RTO_IN_TRANSIT', 'RETURNED_TO_ORIGIN', 'LOST', 'CANCELLED')`,
)
@Check('ck_shipments_amounts', `"cod_amount" >= 0 AND "declared_value" >= 0`)
@Check(
  'ck_shipments_tracking',
  `"status" IN ('PENDING_BOOKING', 'BOOKING_FAILED', 'CANCELLED') OR "tracking_number" IS NOT NULL`,
)
export class Shipment {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_shipments' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_shipments_order' })
  order?: Order;

  @Column({ name: 'courier_id', type: 'uuid' })
  courierId!: string;

  @ManyToOne(() => Courier, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'courier_id', foreignKeyConstraintName: 'fk_shipments_courier' })
  courier?: Courier;

  @Column({ type: 'text' })
  direction!: ShipmentDirection;

  @Column({ type: 'text' })
  status!: ShipmentStatus;

  @Column({ name: 'tracking_number', type: 'text', nullable: true })
  trackingNumber!: string | null;

  /** The courier's own id of the booking, when it has one besides the tracking number. */
  @Column({ name: 'courier_reference', type: 'text', nullable: true })
  courierReference!: string | null;

  /** What the courier collects at the door, in paisa; 0 when everything is paid. */
  @Column({ name: 'cod_amount', ...money })
  codAmount!: number;

  /** The items after the discount, in paisa. */
  @Column({ name: 'declared_value', ...money })
  declaredValue!: number;

  /** The last exchange with the courier; personal data masked, secrets redacted. */
  @Column({ name: 'booking_request', type: 'jsonb', nullable: true })
  bookingRequest!: Record<string, unknown> | null;

  @Column({ name: 'booking_response', type: 'jsonb', nullable: true })
  bookingResponse!: Record<string, unknown> | null;

  @Column({ name: 'booked_at', type: 'timestamptz', nullable: true })
  bookedAt!: Date | null;

  /** The packer who asked for the booking. */
  @Column({ name: 'booked_by', type: 'uuid' })
  bookedBy!: string;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'booked_by', foreignKeyConstraintName: 'fk_shipments_booked_by' })
  booker?: StaffUser;

  @Column({ name: 'booking_attempts', type: 'integer', default: 0 })
  bookingAttempts!: number;

  /** What the courier (or the connection to it) answered; staff read it. */
  @Column({ name: 'last_booking_error', type: 'text', nullable: true })
  lastBookingError!: string | null;

  /** In the private bucket. Null: not fetched yet, or out of date after a change. */
  @Column({ name: 'label_file_key', type: 'text', nullable: true })
  labelFileKey!: string | null;

  @Column({ name: 'label_format', type: 'text', nullable: true })
  labelFormat!: string | null;

  /** Goes up when the booking changes, so a label fetched before that is thrown away. */
  @Column({ name: 'label_revision', type: 'integer', default: 1 })
  labelRevision!: number;

  @Column({ name: 'last_label_error', type: 'text', nullable: true })
  lastLabelError!: string | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt!: Date | null;

  @Column({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason!: string | null;

  @OneToMany(() => ShipmentPackage, (pack) => pack.shipment)
  packages?: ShipmentPackage[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
