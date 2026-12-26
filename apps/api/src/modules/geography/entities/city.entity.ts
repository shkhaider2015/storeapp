import { type Province } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
} from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';

/**
 * A city we deliver to (docs/02-data-model.md §7). Shipping zones, fees and the admin
 * screens arrive in Phase 10.
 */
@Entity('cities')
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

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  /** Other spellings, to match courier city lists. */
  @Column({ type: 'text', array: true, default: () => `'{}'` })
  aliases!: string[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
