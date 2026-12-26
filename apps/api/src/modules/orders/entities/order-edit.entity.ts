import { type CourierAction, type OrderBalanceAction, type OrderEditPart } from '@storeapp/shared';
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
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { Order } from './order.entity';

const money = { type: 'bigint', transformer: bigintNumber } as const;

/** One value before and after; personal data is masked (the row can never be erased). */
export interface FieldChange {
  field: string;
  before: string | number | null;
  after: string | number | null;
}

/** One line before and after. */
export interface LineChange {
  itemId: string | null;
  variantId: string;
  sku: string;
  before: number;
  after: number;
  unitPrice: number;
}

export interface EditChanges {
  fields: FieldChange[];
  lines: LineChange[];
}

/**
 * A change staff made to an order (docs/11-workflows.md §6): what changed, the totals before
 * and after, and what that means for the money and the courier. Append-only.
 */
@Entity('order_edits')
@Index('ix_order_edits_order', ['orderId', 'createdAt'])
@Index('ix_order_edits_edited_by', ['editedBy'])
@Check(
  'ck_order_edits_balance_action',
  `"balance_action" IN ('NONE', 'REFUND_DUE', 'COLLECT_DIFFERENCE', 'COD_AMOUNT_UPDATED')`,
)
@Check(
  'ck_order_edits_courier_action',
  `"courier_action" IN ('NONE', 'UPDATE', 'REBOOK', 'CANCEL')`,
)
@Check(
  'ck_order_edits_amounts',
  `"total_before" >= 0 AND "total_after" >= 0 AND "balance_amount" >= 0`,
)
export class OrderEdit {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_order_edits' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_order_edits_order' })
  order?: Order;

  @Column({ name: 'edited_by', type: 'uuid' })
  editedBy!: string;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'edited_by', foreignKeyConstraintName: 'fk_order_edits_edited_by' })
  editor?: StaffUser;

  @Column({ type: 'text' })
  reason!: string;

  @Column({ type: 'text', array: true })
  parts!: OrderEditPart[];

  @Column({ type: 'jsonb' })
  changes!: EditChanges;

  @Column({ name: 'total_before', ...money })
  totalBefore!: number;

  @Column({ name: 'total_after', ...money })
  totalAfter!: number;

  @Column({ name: 'balance_action', type: 'text' })
  balanceAction!: OrderBalanceAction;

  /** To refund, to collect, or the new COD amount; 0 with NONE. */
  @Column({ name: 'balance_amount', ...money, default: 0 })
  balanceAmount!: number;

  /** The order went back to CONFIRMED to be picked again. */
  @Column({ type: 'boolean', default: false })
  restarted!: boolean;

  /** What the edit asks of the courier booking. */
  @Column({ name: 'courier_action', type: 'text', default: 'NONE' })
  courierAction!: CourierAction;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
