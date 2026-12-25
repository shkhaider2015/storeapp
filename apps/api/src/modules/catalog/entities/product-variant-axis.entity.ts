import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Attribute } from './attribute.entity';
import { Product } from './product.entity';

/** A VARIANT attribute this product comes in: a shirt uses Size and Colour, a perfume Volume. */
@Entity('product_variant_axes')
@Audited({ entityType: 'product_variant_axis' })
@Index('ix_product_variant_axes_attribute', ['attributeId'])
export class ProductVariantAxis {
  @PrimaryColumn({
    name: 'product_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_product_variant_axes',
  })
  productId!: string;

  @PrimaryColumn({
    name: 'attribute_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_product_variant_axes',
  })
  attributeId!: string;

  @ManyToOne(() => Product, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'fk_product_variant_axes_product' })
  product?: Product;

  @ManyToOne(() => Attribute, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'attribute_id',
    foreignKeyConstraintName: 'fk_product_variant_axes_attribute',
  })
  attribute?: Attribute;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;
}
