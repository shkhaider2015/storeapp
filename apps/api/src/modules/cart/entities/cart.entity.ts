import {
  BeforeInsert,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';
import { Customer } from '../../customers/entities/customer.entity';

/** A signed-in customer's cart, the same on every device. Guests' carts are in Redis. */
@Entity('carts')
@Index('uq_carts_customer', ['customerId'], { unique: true })
export class Cart {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_carts' })
  id!: string;

  @Column({ name: 'customer_id', type: 'uuid' })
  customerId!: string;

  @ManyToOne(() => Customer, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'customer_id', foreignKeyConstraintName: 'fk_carts_customer' })
  customer?: Customer;

  @Column({ name: 'coupon_code', type: 'text', nullable: true })
  couponCode!: string | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
