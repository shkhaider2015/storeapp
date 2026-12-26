import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Category } from '../../catalog/entities/category.entity';
import { Coupon } from './coupon.entity';

/** A category a coupon is limited to (`scope` CATEGORIES). */
@Entity('coupon_categories')
@Audited({ entityType: 'coupon_category' })
@Index('ix_coupon_categories_category', ['categoryId'])
export class CouponCategory {
  @PrimaryColumn({
    name: 'coupon_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_coupon_categories',
  })
  couponId!: string;

  @PrimaryColumn({
    name: 'category_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_coupon_categories',
  })
  categoryId!: string;

  @ManyToOne(() => Coupon, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'coupon_id', foreignKeyConstraintName: 'fk_coupon_categories_coupon' })
  coupon?: Coupon;

  @ManyToOne(() => Category, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'category_id', foreignKeyConstraintName: 'fk_coupon_categories_category' })
  category?: Category;
}
