import { type ProductStatus } from '@storeapp/shared';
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
import { StaffUser } from '../../staff/entities/staff-user.entity';
import { Category } from './category.entity';

/**
 * A product (docs/02-data-model.md §4). What is sold is its variants; even a product
 * without choices has one. `urdu_complete`, `min_price`, `max_price` and `has_stock` are
 * derived and kept by ProductRecordsService; `status` changes through the state machine.
 */
@Entity('products')
@Audited({
  entityType: 'product',
  exclude: [
    'urduComplete',
    'minPrice',
    'maxPrice',
    'hasStock',
    'searchEn',
    'searchUr',
    'searchText',
    'createdBy',
    'updatedBy',
  ],
})
@Index('uq_products_slug', ['slug'], { unique: true, where: '"deleted_at" IS NULL' })
@Index('ix_products_status_published', ['status', 'publishedAt'])
@Index('ix_products_category_status', ['primaryCategoryId', 'status'])
@Index('ix_products_min_price', ['minPrice'])
@Index('ix_products_search_en', ['searchEn'], { type: 'gin' })
@Index('ix_products_search_ur', ['searchUr'], { type: 'gin' })
@Index('ix_products_search_text', { synchronize: false }) // GIN with gin_trgm_ops
@Index('ix_products_created_by', ['createdBy'])
@Index('ix_products_updated_by', ['updatedBy'])
@Check('ck_products_status', `"status" IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')`)
@Check(
  'ck_products_published',
  `"status" <> 'PUBLISHED' OR ("name_ur" IS NOT NULL AND "published_at" IS NOT NULL)`,
)
export class Product {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_products' })
  id!: string;

  @Column({ type: 'text' })
  slug!: string;

  /** Decides the product's attributes. */
  @Column({ name: 'primary_category_id', type: 'uuid' })
  primaryCategoryId!: string;

  @ManyToOne(() => Category, { onDelete: 'NO ACTION' })
  @JoinColumn({
    name: 'primary_category_id',
    foreignKeyConstraintName: 'fk_products_primary_category',
  })
  primaryCategory?: Category;

  @Column({ name: 'name_en', type: 'text' })
  nameEn!: string;

  @Column({ name: 'name_ur', type: 'text', nullable: true })
  nameUr!: string | null;

  @Column({ name: 'short_description_en', type: 'text', nullable: true })
  shortDescriptionEn!: string | null;

  @Column({ name: 'short_description_ur', type: 'text', nullable: true })
  shortDescriptionUr!: string | null;

  @Column({ name: 'description_en', type: 'text', nullable: true })
  descriptionEn!: string | null;

  @Column({ name: 'description_ur', type: 'text', nullable: true })
  descriptionUr!: string | null;

  @Column({ name: 'seo_title_en', type: 'text', nullable: true })
  seoTitleEn!: string | null;

  @Column({ name: 'seo_title_ur', type: 'text', nullable: true })
  seoTitleUr!: string | null;

  @Column({ name: 'seo_description_en', type: 'text', nullable: true })
  seoDescriptionEn!: string | null;

  @Column({ name: 'seo_description_ur', type: 'text', nullable: true })
  seoDescriptionUr!: string | null;

  @Column({ type: 'text' })
  status!: ProductStatus;

  /** No Urdu text is missing, TEXT specifications included. */
  @Column({ name: 'urdu_complete', type: 'boolean', default: false })
  urduComplete!: boolean;

  /** First publication; "newest" sorts by it. */
  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt!: Date | null;

  @Column({ name: 'is_featured', type: 'boolean', default: false })
  isFeatured!: boolean;

  /** Null = same as the primary category. */
  @Column({ name: 'is_returnable', type: 'boolean', nullable: true })
  isReturnable!: boolean | null;

  /** Of active variants; null without any. */
  @Column({ name: 'min_price', type: 'bigint', nullable: true, transformer: bigintNumber })
  minPrice!: number | null;

  @Column({ name: 'max_price', type: 'bigint', nullable: true, transformer: bigintNumber })
  maxPrice!: number | null;

  /** Any active variant has stock. */
  @Column({ name: 'has_stock', type: 'boolean', default: false })
  hasStock!: boolean;

  /** Written by refresh_product_search() only, and read in SQL: never loaded. */
  @Column({ name: 'search_en', type: 'tsvector', nullable: true, select: false })
  searchEn?: string | null;

  @Column({ name: 'search_ur', type: 'tsvector', nullable: true, select: false })
  searchUr?: string | null;

  /** Names and categories in both languages, for misspelled words. */
  @Column({ name: 'search_text', type: 'text', nullable: true, select: false })
  searchText?: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'fk_products_created_by' })
  creator?: StaffUser | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by', foreignKeyConstraintName: 'fk_products_updated_by' })
  updater?: StaffUser | null;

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
