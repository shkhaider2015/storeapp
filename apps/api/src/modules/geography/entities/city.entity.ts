import { type Province } from '@storeapp/shared';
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
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';
import { ShippingZone } from '../../shipping/entities/shipping-zone.entity';

/** A city we deliver to (docs/02-data-model.md §7). */
@Entity('cities')
@Audited({ entityType: 'city' })
@Index('ix_cities_shipping_zone', ['shippingZoneId'])
@Index('uq_cities_name', ['province', 'nameEn'], { unique: true })
@Check(
  'ck_cities_province',
  `"province" IN ('PUNJAB', 'SINDH', 'KHYBER_PAKHTUNKHWA', 'BALOCHISTAN', 'ISLAMABAD', 'AZAD_KASHMIR', 'GILGIT_BALTISTAN')`,
)
export class City {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_cities' })
  id!: string;

  @Column({ name: 'name_en', type: 'text' })
  nameEn!: string;

  @Column({ name: 'name_ur', type: 'text' })
  nameUr!: string;

  @Column({ type: 'text' })
  province!: Province;

  /** Null = the store's default fee. */
  @Column({ name: 'shipping_zone_id', type: 'uuid', nullable: true })
  shippingZoneId!: string | null;

  @ManyToOne(() => ShippingZone, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'shipping_zone_id', foreignKeyConstraintName: 'fk_cities_shipping_zone' })
  shippingZone?: ShippingZone | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  /** Other spellings, to match courier city lists. */
  @Column({ type: 'text', array: true, default: () => `'{}'` })
  aliases!: string[];

  @VersionColumn({ default: 1 })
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
