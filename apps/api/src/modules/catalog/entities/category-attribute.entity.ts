import { type AttributeRole } from '@storeapp/shared';
import { Check, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Attribute } from './attribute.entity';
import { Category } from './category.entity';

/**
 * An attribute assigned to a category; its subcategories inherit it. A subcategory may
 * assign it again to change `is_required` / `is_filterable`, never the role.
 */
@Entity('category_attributes')
@Audited({ entityType: 'category_attribute' })
@Index('ix_category_attributes_attribute', ['attributeId'])
@Check('ck_category_attributes_role', `"role" IN ('VARIANT', 'SPECIFICATION')`)
export class CategoryAttribute {
  @PrimaryColumn({
    name: 'category_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_category_attributes',
  })
  categoryId!: string;

  @PrimaryColumn({
    name: 'attribute_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_category_attributes',
  })
  attributeId!: string;

  @ManyToOne(() => Category, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'category_id',
    foreignKeyConstraintName: 'fk_category_attributes_category',
  })
  category?: Category;

  @ManyToOne(() => Attribute, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'attribute_id',
    foreignKeyConstraintName: 'fk_category_attributes_attribute',
  })
  attribute?: Attribute;

  @Column({ type: 'text' })
  role!: AttributeRole;

  /** Specification must be filled / variant axis must be set before a product is published. */
  @Column({ name: 'is_required', type: 'boolean', default: false })
  isRequired!: boolean;

  /** Offered as a storefront filter on this category and below. */
  @Column({ name: 'is_filterable', type: 'boolean', default: false })
  isFilterable!: boolean;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;
}
