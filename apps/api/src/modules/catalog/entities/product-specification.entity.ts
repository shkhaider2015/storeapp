import {
  BeforeInsert,
  Check,
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { numericNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { AttributeValue } from './attribute-value.entity';
import { Attribute } from './attribute.entity';
import { Product } from './product.entity';

/**
 * One specification value. SELECT and COLOR_SWATCH attributes may have several rows (e.g.
 * fragrance notes); TEXT and NUMBER have one.
 */
@Entity('product_specifications')
@Audited({ entityType: 'product_specification' })
@Index('uq_product_specifications_value', ['productId', 'attributeId', 'attributeValueId'], {
  unique: true,
  where: '"attribute_value_id" IS NOT NULL',
})
@Index('uq_product_specifications_single', ['productId', 'attributeId'], {
  unique: true,
  where: '"attribute_value_id" IS NULL',
})
@Index('ix_product_specifications_attribute', ['attributeId'])
@Index('ix_product_specifications_attribute_value', ['attributeValueId', 'productId'])
@Check(
  'ck_product_specifications_one_kind',
  `num_nonnulls("attribute_value_id", "text_en", "number_value") = 1`,
)
@Check('ck_product_specifications_text', `"text_ur" IS NULL OR "text_en" IS NOT NULL`)
export class ProductSpecification {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_product_specifications' })
  id!: string;

  @Column({ name: 'product_id', type: 'uuid' })
  productId!: string;

  @ManyToOne(() => Product, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'product_id',
    foreignKeyConstraintName: 'fk_product_specifications_product',
  })
  product?: Product;

  @Column({ name: 'attribute_id', type: 'uuid' })
  attributeId!: string;

  @ManyToOne(() => Attribute, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'attribute_id',
    foreignKeyConstraintName: 'fk_product_specifications_attribute',
  })
  attribute?: Attribute;

  /** SELECT and COLOR_SWATCH. */
  @Column({ name: 'attribute_value_id', type: 'uuid', nullable: true })
  attributeValueId!: string | null;

  @ManyToOne(() => AttributeValue, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'attribute_value_id',
    foreignKeyConstraintName: 'fk_product_specifications_value',
  })
  attributeValue?: AttributeValue | null;

  /** TEXT. */
  @Column({ name: 'text_en', type: 'text', nullable: true })
  textEn!: string | null;

  @Column({ name: 'text_ur', type: 'text', nullable: true })
  textUr!: string | null;

  /** NUMBER, in the attribute's unit. */
  @Column({
    name: 'number_value',
    type: 'numeric',
    precision: 12,
    scale: 3,
    nullable: true,
    transformer: numericNumber,
  })
  numberValue!: number | null;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
