import {
  type ImageMimeType,
  type ImagePurpose,
  type ImageRenditionName,
  type ImageStatus,
} from '@storeapp/shared';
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
} from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { uuidv7 } from '../../../core/database/uuid';
import { StaffUser } from '../../staff/entities/staff-user.entity';

export interface StoredRendition {
  /** Key in the public bucket; the address is added when it is read (the CDN can change). */
  key: string;
  width: number;
  height: number;
  bytes: number;
}
export type StoredRenditions = Partial<
  Record<ImageRenditionName, { webp: StoredRendition; jpeg: StoredRendition }>
>;

/**
 * An uploaded picture (docs/02-data-model.md §3). `status` changes only through the image
 * state machine. Soft-deleted rows disappear once the worker has removed the files.
 */
@Entity('images')
@Audited({ entityType: 'image', exclude: ['originalKey', 'renditions', 'blurDataUrl'] })
@Index('ix_images_created_by', ['createdBy'])
@Index('ix_images_created_at', ['createdAt'])
@Index('ix_images_deleted_at', ['deletedAt'], { where: '"deleted_at" IS NOT NULL' })
@Check(
  'ck_images_purpose',
  `"purpose" IN ('CATALOG', 'CATEGORY', 'BANNER', 'BRAND', 'RETURN_EVIDENCE')`,
)
@Check('ck_images_mime', `"mime" IN ('image/jpeg', 'image/png', 'image/webp')`)
@Check('ck_images_status', `"status" IN ('PENDING', 'PROCESSING', 'READY', 'FAILED')`)
@Check('ck_images_size', `"bytes" > 0 AND "width" > 0 AND "height" > 0`)
@Check('ck_images_ready', `"status" <> 'READY' OR "blur_data_url" IS NOT NULL`)
export class Image {
  @PrimaryColumn({ type: 'uuid', primaryKeyConstraintName: 'pk_images' })
  id!: string;

  @Column({ type: 'text' })
  purpose!: ImagePurpose;

  /** Key in the private bucket; kept for reprocessing, never served. */
  @Column({ name: 'original_key', type: 'text' })
  originalKey!: string;

  /** Of the original, like `bytes`; found from its content. */
  @Column({ type: 'text' })
  mime!: ImageMimeType;

  @Column({ type: 'integer' })
  bytes!: number;

  /** As displayed, after applying the EXIF orientation. */
  @Column({ type: 'integer' })
  width!: number;

  @Column({ type: 'integer' })
  height!: number;

  @Column({ type: 'text' })
  status!: ImageStatus;

  @Column({ type: 'jsonb', default: () => `'{}'` })
  renditions!: StoredRenditions;

  @Column({ name: 'blur_data_url', type: 'text', nullable: true })
  blurDataUrl!: string | null;

  @Column({ name: 'alt_en', type: 'text', nullable: true })
  altEn!: string | null;

  @Column({ name: 'alt_ur', type: 'text', nullable: true })
  altUr!: string | null;

  /** The staff user who uploaded it; null for customers' photos. */
  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy!: string | null;

  @ManyToOne(() => StaffUser, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by', foreignKeyConstraintName: 'fk_images_created_by' })
  creator?: StaffUser | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz' })
  deletedAt!: Date | null;

  @BeforeInsert()
  assignId(): void {
    this.id ??= uuidv7();
  }
}
