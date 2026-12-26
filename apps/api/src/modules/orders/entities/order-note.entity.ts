import { type OrderNoteKind } from '@storeapp/shared';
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
import { uuidv7 } from '../../../core/database/uuid';
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { Order } from './order.entity';

/** What staff wrote down about an order, and its confirmation calls. Append-only. */
@Entity('order_notes')
@Index('ix_order_notes_order', ['orderId', 'createdAt'])
@Index('ix_order_notes_created_by', ['createdBy'])
@Check('ck_order_notes_kind', `"kind" IN ('NOTE', 'CALL_REACHED', 'CALL_UNREACHABLE')`)
@Check('ck_order_notes_body', `"kind" <> 'NOTE' OR "body" IS NOT NULL`)
export class OrderNote {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_order_notes' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_order_notes_order' })
  order?: Order;

  @Column({ type: 'text' })
  kind!: OrderNoteKind;

  /** Only staff read it; optional for calls. */
  @Column({ type: 'text', nullable: true })
  body!: string | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => StaffUser, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'fk_order_notes_created_by' })
  author?: StaffUser;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
