import { Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Product } from '../../catalog/entities/product.entity';
import { Coupon } from './coupon.entity';

/** A product a coupon is limited to (`scope` PRODUCTS). */
@Entity('coupon_products')
@Audited({ entityType: 'coupon_product' })
@Index('ix_coupon_products_product', ['productId'])
export class CouponProduct {
  @PrimaryColumn({
    name: 'coupon_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_coupon_products',
  })
  couponId!: string;

  @PrimaryColumn({
    name: 'product_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_coupon_products',
  })
  productId!: string;

  @ManyToOne(() => Coupon, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'coupon_id', foreignKeyConstraintName: 'fk_coupon_products_coupon' })
  coupon?: Coupon;

  @ManyToOne(() => Product, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'fk_coupon_products_product' })
  product?: Product;
}
