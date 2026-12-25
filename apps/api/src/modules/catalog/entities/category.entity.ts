import { type CategoryStatus } from '@storeapp/shared';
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
import { uuidv7 } from '../../../core/database/uuid';
import { Image } from '../../media/entities/image.entity';

/**
 * A node of the category tree (docs/02-data-model.md §4). `path` and `depth` are derived
 * from `parent_id` and kept by CategoriesService; `status` changes only through the
 * category state machine.
 */
@Entity('categories')
@Audited({ entityType: 'category', exclude: ['path', 'depth'] })
@Index('uq_categories_slug', ['slug'], { unique: true, where: '"deleted_at" IS NULL' })
@Index('ix_categories_parent', ['parentId', 'sortOrder'])
@Index('ix_categories_image', ['imageId'])
@Index('ix_categories_path', ['path'], { spatial: true }) // GiST, for subtree queries
@Check('ck_categories_status', `"status" IN ('DRAFT', 'PUBLISHED')`)
@Check('ck_categories_depth', `"depth" = nlevel("path") - 1`)
@Check('ck_categories_root', `("parent_id" IS NULL) = ("depth" = 0)`)
@Check('ck_categories_root_returnable', `"parent_id" IS NOT NULL OR "is_returnable" IS NOT NULL`)
@Check('ck_categories_published_urdu', `"status" <> 'PUBLISHED' OR "name_ur" IS NOT NULL`)
export class Category {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_categories' })
  id!: string;

  @Column({ name: 'parent_id', type: 'uuid', nullable: true })
  parentId!: string | null;

  @ManyToOne(() => Category, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'parent_id', foreignKeyConstraintName: 'fk_categories_parent' })
  parent?: Category | null;

  /** Ids from the top level down to this category, without hyphens, joined by dots. */
  @Column({ type: 'ltree' })
  path!: string;

  /** 0 for a top-level category. */
  @Column({ type: 'smallint' })
  depth!: number;

  @Column({ type: 'text' })
  slug!: string;

  @Column({ name: 'name_en', type: 'text' })
  nameEn!: string;

  @Column({ name: 'name_ur', type: 'text', nullable: true })
  nameUr!: string | null;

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

  @Column({ name: 'image_id', type: 'uuid', nullable: true })
  imageId!: string | null;

  @ManyToOne(() => Image, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'image_id', foreignKeyConstraintName: 'fk_categories_image' })
  image?: Image | null;

  /** Null on a subcategory = same as its parent. */
  @Column({ name: 'is_returnable', type: 'boolean', nullable: true })
  isReturnable!: boolean | null;

  /** Order among its siblings. */
  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;

  /** Temporarily hides a published category (and everything below it). */
  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ type: 'text' })
  status!: CategoryStatus;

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
