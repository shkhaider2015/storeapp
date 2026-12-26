import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { ProductVariant } from '../../catalog/entities/product-variant.entity';
import { Cart } from './cart.entity';

/** Only what and how many: prices are always read live. */
@Entity('cart_items')
@Index('ix_cart_items_variant', ['variantId'])
@Check('ck_cart_items_quantity', `"quantity" > 0`)
export class CartItem {
  @PrimaryColumn({ name: 'cart_id', type: 'uuid', primaryKeyConstraintName: 'pk_cart_items' })
  cartId!: string;

  @PrimaryColumn({ name: 'variant_id', type: 'uuid', primaryKeyConstraintName: 'pk_cart_items' })
  variantId!: string;

  @ManyToOne(() => Cart, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cart_id', foreignKeyConstraintName: 'fk_cart_items_cart' })
  cart?: Cart;

  @ManyToOne(() => ProductVariant, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'variant_id', foreignKeyConstraintName: 'fk_cart_items_variant' })
  variant?: ProductVariant;

  @Column({ type: 'integer' })
  quantity!: number;

  @CreateDateColumn({ name: 'added_at', type: 'timestamptz' })
  addedAt!: Date;
}
