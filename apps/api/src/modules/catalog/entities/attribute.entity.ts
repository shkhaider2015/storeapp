import { type AttributeType, type FilterDisplay } from '@storeapp/shared';
import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';

/**
 * A product property such as Size, Colour or Volume. `code` and `type` never change:
 * filter URLs and stored product data depend on them.
 */
@Entity('attributes')
@Audited({ entityType: 'attribute' })
@Index('uq_attributes_code', ['code'], { unique: true, where: '"deleted_at" IS NULL' })
@Index('ix_attributes_sort', ['sortOrder'])
@Check('ck_attributes_type', `"type" IN ('SELECT', 'COLOR_SWATCH', 'TEXT', 'NUMBER')`)
@Check(
  'ck_attributes_filter_display',
  `"filter_display" IN ('CHECKBOX', 'SWATCH', 'RANGE', 'NONE')`,
)
@Check('ck_attributes_unit', `"unit" IS NULL OR "type" = 'NUMBER'`)
@Check('ck_attributes_active_urdu', `NOT "is_active" OR "name_ur" IS NOT NULL`)
export class Attribute {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_attributes' })
  id!: string;

  @Column({ type: 'text' })
  code!: string;

  @Column({ name: 'name_en', type: 'text' })
  nameEn!: string;

  @Column({ name: 'name_ur', type: 'text', nullable: true })
  nameUr!: string | null;

  @Column({ type: 'text' })
  type!: AttributeType;

  /** NUMBER only, e.g. `ml`; not translated. */
  @Column({ type: 'text', nullable: true })
  unit!: string | null;

  @Column({ name: 'filter_display', type: 'text' })
  filterDisplay!: FilterDisplay;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;

  /** The attribute's "published" state: needs its Urdu name. */
  @Column({ name: 'is_active', type: 'boolean', default: false })
  isActive!: boolean;

  @VersionColumn()
  version!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  deletedAt!: Date | null;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
