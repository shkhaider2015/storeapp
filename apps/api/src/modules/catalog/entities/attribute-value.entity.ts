import {
  BeforeInsert,
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
  VersionColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { numericNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { Attribute } from './attribute.entity';

/**
 * A choice of a SELECT, COLOR_SWATCH or NUMBER attribute. `code` and `numeric_value`
 * never change; the code appears in filter URLs.
 */
@Entity('attribute_values')
@Audited({ entityType: 'attribute_value' })
@Index('uq_attribute_values_code', ['attributeId', 'code'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
@Index('ix_attribute_values_attribute', ['attributeId', 'sortOrder'])
@Check('ck_attribute_values_color', `"color_hex" ~ '^#[0-9A-F]{6}$'`)
@Check('ck_attribute_values_numeric', `"numeric_value" >= 0`)
@Check('ck_attribute_values_active_urdu', `NOT "is_active" OR "label_ur" IS NOT NULL`)
export class AttributeValue {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_attribute_values' })
  id!: string;

  @Column({ name: 'attribute_id', type: 'uuid' })
  attributeId!: string;

  @ManyToOne(() => Attribute, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'attribute_id',
    foreignKeyConstraintName: 'fk_attribute_values_attribute',
  })
  attribute?: Attribute;

  @Column({ type: 'text' })
  code!: string;

  @Column({ name: 'label_en', type: 'text' })
  labelEn!: string;

  @Column({ name: 'label_ur', type: 'text', nullable: true })
  labelUr!: string | null;

  /** COLOR_SWATCH only: `#RRGGBB`, upper case. */
  @Column({ name: 'color_hex', type: 'text', nullable: true })
  colorHex!: string | null;

  /** NUMBER only. */
  @Column({
    name: 'numeric_value',
    type: 'numeric',
    precision: 12,
    scale: 3,
    nullable: true,
    transformer: numericNumber,
  })
  numericValue!: number | null;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;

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
