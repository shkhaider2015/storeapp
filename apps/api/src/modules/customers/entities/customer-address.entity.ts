import { maskPhone, maskText } from '@storeapp/shared';
import {
  BeforeInsert,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';
import { City } from '../../geography/entities/city.entity';
import { Customer } from './customer.entity';

/** A saved delivery address. A customer with addresses always has exactly one default. */
@Entity('customer_addresses')
@Audited({
  entityType: 'customer_address',
  mask: {
    fullName: maskText,
    phoneE164: maskPhone,
    area: maskText,
    addressLine1: maskText,
    addressLine2: maskText,
    landmark: maskText,
  },
})
@Index('ix_customer_addresses_customer', ['customerId', 'createdAt'])
@Index('ix_customer_addresses_city', ['cityId'])
@Index('uq_customer_addresses_default', ['customerId'], { unique: true, where: '"is_default"' })
export class CustomerAddress {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_customer_addresses' })
  id!: string;

  @Column({ name: 'customer_id', type: 'uuid' })
  customerId!: string;

  @ManyToOne(() => Customer, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'customer_id',
    foreignKeyConstraintName: 'fk_customer_addresses_customer',
  })
  customer?: Customer;

  /** The customer's own name for it, e.g. "Home". */
  @Column({ type: 'text', nullable: true })
  label!: string | null;

  /** Who receives the parcel, and the number the courier calls. */
  @Column({ name: 'full_name', type: 'text' })
  fullName!: string;

  @Column({ name: 'phone_e164', type: 'text' })
  phoneE164!: string;

  @Column({ name: 'city_id', type: 'uuid' })
  cityId!: string;

  @ManyToOne(() => City, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'city_id', foreignKeyConstraintName: 'fk_customer_addresses_city' })
  city?: City;

  @Column({ type: 'text', nullable: true })
  area!: string | null;

  @Column({ name: 'address_line1', type: 'text' })
  addressLine1!: string;

  @Column({ name: 'address_line2', type: 'text', nullable: true })
  addressLine2!: string | null;

  @Column({ type: 'text', nullable: true })
  landmark!: string | null;

  @Column({ name: 'postal_code', type: 'text', nullable: true })
  postalCode!: string | null;

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
