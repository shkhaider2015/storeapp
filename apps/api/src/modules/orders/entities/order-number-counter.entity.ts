import { Column, Entity, PrimaryColumn } from 'typeorm';

/** The last order number of each calendar year in Asia/Karachi. */
@Entity('order_number_counters')
export class OrderNumberCounter {
  @PrimaryColumn({ type: 'integer', primaryKeyConstraintName: 'pk_order_number_counters' })
  year!: number;

  @Column({ name: 'last_value', type: 'integer' })
  lastValue!: number;
}
