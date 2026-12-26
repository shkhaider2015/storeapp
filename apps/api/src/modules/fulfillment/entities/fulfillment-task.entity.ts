import { type FulfillmentStage, type FulfillmentTaskStatus } from '@storeapp/shared';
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
} from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';
import { Order } from '../../orders/entities/order.entity';
import { StaffUser } from '../../staff/entities/staff-user.entity';

/**
 * Picking, verifying or packing one order (docs/02-data-model.md §11). An order has at most one
 * active task, and the two always move together, in one transaction. `status` changes only
 * through the task machine.
 */
@Entity('fulfillment_tasks')
@Index('uq_fulfillment_tasks_active', ['orderId'], {
  unique: true,
  where: `"status" IN ('WAITING', 'CLAIMED', 'BLOCKED')`,
})
@Index('uq_fulfillment_tasks_round', ['orderId', 'stage', 'round'], { unique: true })
@Index('ix_fulfillment_tasks_queue', ['stage', 'status', 'createdAt'])
@Index('ix_fulfillment_tasks_assigned_to', ['assignedTo', 'status'])
@Index('ix_fulfillment_tasks_completed_by', ['completedBy'])
@Index('ix_fulfillment_tasks_mismatch', ['mismatchTaskId'])
@Check('ck_fulfillment_tasks_stage', `"stage" IN ('PICK', 'VERIFY', 'PACK')`)
@Check(
  'ck_fulfillment_tasks_status',
  `"status" IN ('WAITING', 'CLAIMED', 'DONE', 'REJECTED', 'BLOCKED', 'CANCELLED')`,
)
@Check('ck_fulfillment_tasks_round', `"round" >= 1`)
export class FulfillmentTask {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_fulfillment_tasks' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_fulfillment_tasks_order' })
  order?: Order;

  @Column({ type: 'text' })
  stage!: FulfillmentStage;

  /** From 1 for each stage of an order: more after a mismatch or an edit. */
  @Column({ type: 'smallint' })
  round!: number;

  @Column({ type: 'text' })
  status!: FulfillmentTaskStatus;

  /** Who has it (or had it, once it ended). Null while it waits. */
  @Column({ name: 'assigned_to', type: 'uuid', nullable: true })
  assignedTo!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'assigned_to',
    foreignKeyConstraintName: 'fk_fulfillment_tasks_assigned_to',
  })
  assignee?: StaffUser | null;

  @Column({ name: 'claimed_at', type: 'timestamptz', nullable: true })
  claimedAt!: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt!: Date | null;

  /** Separation of duties reads this: who picked an order never verifies it. */
  @Column({ name: 'completed_by', type: 'uuid', nullable: true })
  completedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'completed_by',
    foreignKeyConstraintName: 'fk_fulfillment_tasks_completed_by',
  })
  completer?: StaffUser | null;

  /** The verification that sent the order back to be picked again: its items say what is wrong. */
  @Column({ name: 'mismatch_task_id', type: 'uuid', nullable: true })
  mismatchTaskId!: string | null;

  @ManyToOne(() => FulfillmentTask, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'mismatch_task_id',
    foreignKeyConstraintName: 'fk_fulfillment_tasks_mismatch',
  })
  mismatchTask?: FulfillmentTask | null;

  /** What the verifier wrote about a mismatch. */
  @Column({ name: 'result_note', type: 'text', nullable: true })
  resultNote!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
