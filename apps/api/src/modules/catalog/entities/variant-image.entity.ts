import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Image } from '../../media/entities/image.entity';
import { ProductVariant } from './product-variant.entity';

/** Gallery images that show this variant, e.g. its colour. Always also in the product's gallery. */
@Entity('variant_images')
@Audited({ entityType: 'variant_image' })
@Index('ix_variant_images_image', ['imageId'])
export class VariantImage {
  @PrimaryColumn({
    name: 'variant_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_variant_images',
  })
  variantId!: string;

  @PrimaryColumn({ name: 'image_id', type: 'uuid', primaryKeyConstraintName: 'pk_variant_images' })
  imageId!: string;

  @ManyToOne(() => ProductVariant, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'variant_id', foreignKeyConstraintName: 'fk_variant_images_variant' })
  variant?: ProductVariant;

  @ManyToOne(() => Image, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'image_id', foreignKeyConstraintName: 'fk_variant_images_image' })
  image?: Image;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;
}
