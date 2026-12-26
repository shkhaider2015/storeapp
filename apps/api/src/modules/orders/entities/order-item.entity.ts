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
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { ProductVariant } from '../../catalog/entities/product-variant.entity';
import { Product } from '../../catalog/entities/product.entity';
import { type VariantOption } from '../../catalog/services/variant-offers.service';
import { Image } from '../../media/entities/image.entity';
import { Order } from './order.entity';

const money = { type: 'bigint', transformer: bigintNumber } as const;

/**
 * One line of an order. Everything shown to people is a copy in both languages, so the order
 * stays readable after the product changes; the ids are for linking and stock.
 */
@Entity('order_items')
@Index('uq_order_items_position', ['orderId', 'position'], { unique: true })
@Index('ix_order_items_product', ['productId'])
@Index('ix_order_items_variant', ['variantId'])
@Index('ix_order_items_image', ['imageId'])
@Check('ck_order_items_quantity', `"quantity" >= 0`)
@Check(
  'ck_order_items_amounts',
  `"unit_price" >= 0 AND "line_subtotal" = "unit_price" * "quantity" AND "discount_amount" BETWEEN 0 AND "line_subtotal" AND "line_total" = "line_subtotal" - "discount_amount" AND "tax_amount" >= 0`,
)
export class OrderItem {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_order_items' })
  id!: string;

  @Column({ name: 'order_id', type: 'uuid' })
  orderId!: string;

  @ManyToOne(() => Order, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'order_id', foreignKeyConstraintName: 'fk_order_items_order' })
  order?: Order;

  /** In the order of the cart. */
  @Column({ type: 'smallint' })
  position!: number;

  @Column({ name: 'product_id', type: 'uuid' })
  productId!: string;

  @ManyToOne(() => Product, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'fk_order_items_product' })
  product?: Product;

  @Column({ name: 'variant_id', type: 'uuid' })
  variantId!: string;

  @ManyToOne(() => ProductVariant, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'variant_id', foreignKeyConstraintName: 'fk_order_items_variant' })
  variant?: ProductVariant;

  @Column({ type: 'text' })
  sku!: string;

  @Column({ name: 'product_slug', type: 'text' })
  productSlug!: string;

  @Column({ name: 'product_name_en', type: 'text' })
  productNameEn!: string;

  @Column({ name: 'product_name_ur', type: 'text' })
  productNameUr!: string;

  /** The chosen values in both languages, in axis order. */
  @Column({ name: 'variant_options', type: 'jsonb', default: () => `'[]'` })
  variantOptions!: VariantOption[];

  /** Its picture then; the reference keeps the files when the product drops it. */
  @Column({ name: 'image_id', type: 'uuid', nullable: true })
  imageId!: string | null;

  @ManyToOne(() => Image, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'image_id', foreignKeyConstraintName: 'fk_order_items_image' })
  image?: Image | null;

  @Column({ name: 'is_returnable', type: 'boolean' })
  isReturnable!: boolean;

  /** Paisa, as all amounts here. */
  @Column({ name: 'unit_price', ...money })
  unitPrice!: number;

  @Column({ name: 'compare_at_price', ...money, nullable: true })
  compareAtPrice!: number | null;

  @Column({ type: 'integer' })
  quantity!: number;

  @Column({ name: 'line_subtotal', ...money })
  lineSubtotal!: number;

  /** Its share of the order's discount: a partial refund needs it. */
  @Column({ name: 'discount_amount', ...money, default: 0 })
  discountAmount!: number;

  @Column({ name: 'line_total', ...money })
  lineTotal!: number;

  /** 0 for now (room for GST). */
  @Column({ name: 'tax_amount', ...money, default: 0 })
  taxAmount!: number;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
