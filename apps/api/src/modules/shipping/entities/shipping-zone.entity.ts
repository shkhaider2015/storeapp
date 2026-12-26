import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';

/**
 * Cities that share a delivery fee (docs/02-data-model.md §7). Cities without an active
 * zone pay the store's default fee.
 */
@Entity('shipping_zones')
@Audited({ entityType: 'shipping_zone' })
@Index('uq_shipping_zones_name', ['name'], { unique: true })
@Check('ck_shipping_zones_fee', `"fee" >= 0`)
@Check('ck_shipping_zones_free_threshold', `"free_shipping_threshold" >= 0`)
export class ShippingZone {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_shipping_zones' })
  id!: string;

  /** For staff only. */
  @Column({ type: 'citext' })
  name!: string;

  @Column({ type: 'bigint', transformer: bigintNumber })
  fee!: number;

  /** Null = the store's threshold. */
  @Column({
    name: 'free_shipping_threshold',
    type: 'bigint',
    nullable: true,
    transformer: bigintNumber,
  })
  freeShippingThreshold!: number | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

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
