import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { AttributeValue } from './attribute-value.entity';
import { Attribute } from './attribute.entity';
import { ProductVariant } from './product-variant.entity';

/**
 * The value a variant has on one axis. Written once with the variant, whose audit entry
 * holds the same ids in `combinationKey`.
 */
@Entity('variant_attribute_values')
@Index('ix_variant_attribute_values_value', ['attributeValueId', 'variantId'])
@Index('ix_variant_attribute_values_attribute', ['attributeId'])
export class VariantAttributeValue {
  @PrimaryColumn({
    name: 'variant_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_variant_attribute_values',
  })
  variantId!: string;

  @PrimaryColumn({
    name: 'attribute_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_variant_attribute_values',
  })
  attributeId!: string;

  @ManyToOne(() => ProductVariant, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'variant_id',
    foreignKeyConstraintName: 'fk_variant_attribute_values_variant',
  })
  variant?: ProductVariant;

  @ManyToOne(() => Attribute, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'attribute_id',
    foreignKeyConstraintName: 'fk_variant_attribute_values_attribute',
  })
  attribute?: Attribute;

  @Column({ name: 'attribute_value_id', type: 'uuid' })
  attributeValueId!: string;

  @ManyToOne(() => AttributeValue, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'attribute_value_id',
    foreignKeyConstraintName: 'fk_variant_attribute_values_value',
  })
  attributeValue?: AttributeValue;
}
