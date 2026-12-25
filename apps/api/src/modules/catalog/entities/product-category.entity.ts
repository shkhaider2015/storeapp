import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Category } from './category.entity';
import { Product } from './product.entity';

/** A category that also lists the product, besides its primary one. */
@Entity('product_categories')
@Audited({ entityType: 'product_category' })
@Index('ix_product_categories_category', ['categoryId'])
export class ProductCategory {
  @PrimaryColumn({
    name: 'product_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_product_categories',
  })
  productId!: string;

  @PrimaryColumn({
    name: 'category_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_product_categories',
  })
  categoryId!: string;

  @ManyToOne(() => Product, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'fk_product_categories_product' })
  product?: Product;

  @ManyToOne(() => Category, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'category_id', foreignKeyConstraintName: 'fk_product_categories_category' })
  category?: Category;
}
