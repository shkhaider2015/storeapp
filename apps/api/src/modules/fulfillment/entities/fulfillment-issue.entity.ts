import {
  type FulfillmentIssueStatus,
  type IssueResolution,
  type PickIssueType,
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
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { Order } from '../../orders/entities/order.entity';
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { FulfillmentTask } from './fulfillment-task.entity';

/**
 * A line that could not be picked (docs/11-workflows.md §5). While one is open its order is
 * ON_HOLD and its task BLOCKED, until ADMIN decides.
 */
@Entity('fulfillment_issues')
@Audited({ entityType: 'fulfillment_issue' })
@Index('uq_fulfillment_issues_open', ['orderId'], { unique: true, where: `"status" = 'OPEN'` })
@Index('ix_fulfillment_issues_order', ['orderId', 'createdAt'])
@Index('ix_fulfillment_issues_task', ['taskId'])
@Index('ix_fulfillment_issues_order_item', ['orderItemId'])
@Index('ix_fulfillment_issues_reported_by', ['reportedBy'])
@Index('ix_fulfillment_issues_resolved_by', ['resolvedBy'])
@Check('ck_fulfillment_issues_type', `"type" IN ('OUT_OF_STOCK', 'DAMAGED')`)
@Check('ck_fulfillment_issues_status', `"status" IN ('OPEN', 'RESOLVED')`)
@Check(
  'ck_fulfillment_issues_resolution',
  `"resolution" IN ('FOUND', 'SUBSTITUTED', 'LINE_CANCELLED', 'WAIT_FOR_RESTOCK', 'ORDER_CANCELLED', 'REPLACED_FROM_STOCK')`,
)
@Check('ck_fulfillment_issues_quantity', `"quantity" > 0`)
// Waiting for a restock is a decision, but it solves nothing yet.
@Check(
  'ck_fulfillment_issues_resolved',
  `"status" = 'OPEN' OR ("resolved_at" IS NOT NULL AND "resolution" IS NOT NULL AND "resolution" <> 'WAIT_FOR_RESTOCK')`,
)
export class FulfillmentIssue {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_fulfillment_issues' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_fulfillment_issues_order' })
  order?: Order;

  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @ManyToOne(() => FulfillmentTask, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'task_id', foreignKeyConstraintName: 'fk_fulfillment_issues_task' })
  task?: FulfillmentTask;

  @Column({ name: 'order_item_id', type: 'uuid' })
  orderItemId!: string;

  @ManyToOne(() => OrderItem, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'order_item_id',
    foreignKeyConstraintName: 'fk_fulfillment_issues_order_item',
  })
  orderItem?: OrderItem;

  @Column({ type: 'text' })
  type!: PickIssueType;

  /** Units that are missing or damaged. */
  @Column({ type: 'integer' })
  quantity!: number;

  /** From the picker. */
  @Column({ type: 'text', nullable: true })
  note!: string | null;

  @Column({ name: 'reported_by', type: 'uuid' })
  reportedBy!: string;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'reported_by',
    foreignKeyConstraintName: 'fk_fulfillment_issues_reported_by',
  })
  reporter?: StaffUser;

  @Column({ type: 'text' })
  status!: FulfillmentIssueStatus;

  @Column({ type: 'text', nullable: true })
  resolution!: IssueResolution | null;

  /** From ADMIN: what was agreed, or when the item is expected. */
  @Column({ name: 'resolution_note', type: 'text', nullable: true })
  resolutionNote!: string | null;

  @Column({ name: 'resolved_by', type: 'uuid', nullable: true })
  resolvedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'resolved_by',
    foreignKeyConstraintName: 'fk_fulfillment_issues_resolved_by',
  })
  resolver?: StaffUser | null;

  @Column({ name: 'resolved_at', type: 'timestamptz', nullable: true })
  resolvedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
