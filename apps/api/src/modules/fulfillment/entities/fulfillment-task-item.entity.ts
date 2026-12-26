import { type TaskItemIssue } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { FulfillmentTask } from './fulfillment-task.entity';

/**
 * One line to pick or verify. Copied from the order when the task is claimed, not before: a
 * waiting task cannot go stale. Released tasks drop theirs, so the next person checks everything.
 */
@Entity('fulfillment_task_items')
@Index('uq_fulfillment_task_items', ['taskId', 'orderItemId'], { unique: true })
@Index('ix_fulfillment_task_items_order_item', ['orderItemId'])
@Index('ix_fulfillment_task_items_checked_by', ['checkedBy'])
@Check(
  'ck_fulfillment_task_items_quantity',
  `"quantity_expected" > 0 AND "quantity_checked" BETWEEN 0 AND "quantity_expected"`,
)
@Check(
  'ck_fulfillment_task_items_issue',
  `"issue" IN ('OUT_OF_STOCK', 'DAMAGED', 'MISMATCH_WRONG_ITEM', 'MISMATCH_QTY', 'MISSING')`,
)
export class FulfillmentTaskItem {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_fulfillment_task_items' })
  id!: string;

  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @ManyToOne(() => FulfillmentTask, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id', foreignKeyConstraintName: 'fk_fulfillment_task_items_task' })
  task?: FulfillmentTask;

  @Column({ name: 'order_item_id', type: 'uuid' })
  orderItemId!: string;

  @ManyToOne(() => OrderItem, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'order_item_id',
    foreignKeyConstraintName: 'fk_fulfillment_task_items_order_item',
  })
  orderItem?: OrderItem;

  @Column({ name: 'quantity_expected', type: 'integer' })
  quantityExpected!: number;

  @Column({ name: 'quantity_checked', type: 'integer', default: 0 })
  quantityChecked!: number;

  @Column({ name: 'checked_at', type: 'timestamptz', nullable: true })
  checkedAt!: Date | null;

  @Column({ name: 'checked_by', type: 'uuid', nullable: true })
  checkedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'checked_by',
    foreignKeyConstraintName: 'fk_fulfillment_task_items_checked_by',
  })
  checker?: StaffUser | null;

  /** The last SKU or barcode scanned for the line. */
  @Column({ name: 'scanned_value', type: 'text', nullable: true })
  scannedValue!: string | null;

  @Column({ type: 'text', nullable: true })
  issue!: TaskItemIssue | null;

  @Column({ name: 'issue_note', type: 'text', nullable: true })
  issueNote!: string | null;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
