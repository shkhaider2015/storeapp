import { type VariantStatus } from '@storeapp/shared';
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
import { bigintNumber } from '../../../core/database/transformers';
import { uuidv7 } from '../../../core/database/uuid';
import { Product } from './product.entity';

/**
 * What is sold: one combination of the product's axes. `stock` is the sellable quantity
 * and is written by InventoryService only (CLAUDE.md rule 5), so it is left out of the
 * audit log: `inventory_movements` records it.
 */
@Entity('product_variants')
@Audited({ entityType: 'product_variant', exclude: ['stock'] })
@Index('uq_product_variants_sku', ['sku'], { unique: true, where: '"deleted_at" IS NULL' })
@Index('uq_product_variants_barcode', ['barcode'], {
  unique: true,
  where: '"deleted_at" IS NULL AND "barcode" IS NOT NULL',
})
@Index('uq_product_variants_combination', ['productId', 'combinationKey'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
@Index('ix_product_variants_product', ['productId', 'position'])
@Index('ix_product_variants_active_stock', ['stock'], {
  where: `"status" = 'ACTIVE' AND "deleted_at" IS NULL`,
})
@Check('ck_product_variants_status', `"status" IN ('ACTIVE', 'DISABLED')`)
@Check('ck_product_variants_stock', `"stock" >= 0`)
@Check('ck_product_variants_price', `"price" > 0`)
@Check('ck_product_variants_compare_at', `"compare_at_price" > "price"`)
@Check('ck_product_variants_weight', `"weight_grams" > 0`)
@Check('ck_product_variants_low_stock', `"low_stock_threshold" >= 0`)
export class ProductVariant {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_product_variants' })
  id!: string;

  @Column({ name: 'product_id', type: 'uuid' })
  productId!: string;

  @ManyToOne(() => Product, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'fk_product_variants_product' })
  product?: Product;

  @Column({ type: 'text' })
  sku!: string;

  @Column({ type: 'text', nullable: true })
  barcode!: string | null;

  /** `combinationKey()` of its value ids; empty for a product without axes. */
  @Column({ name: 'combination_key', type: 'text' })
  combinationKey!: string;

  @Column({ type: 'bigint', transformer: bigintNumber })
  price!: number;

  /** The crossed-out "was" price. */
  @Column({ name: 'compare_at_price', type: 'bigint', nullable: true, transformer: bigintNumber })
  compareAtPrice!: number | null;

  @Column({ type: 'integer', default: 0 })
  stock!: number;

  /** Null = the store's `low_stock_default`. */
  @Column({ name: 'low_stock_threshold', type: 'integer', nullable: true })
  lowStockThreshold!: number | null;

  @Column({ name: 'weight_grams', type: 'integer', nullable: true })
  weightGrams!: number | null;

  @Column({ type: 'text' })
  status!: VariantStatus;

  @Column({ type: 'integer', default: 0 })
  position!: number;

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
