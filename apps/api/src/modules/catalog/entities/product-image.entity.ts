import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';
import { Audited } from '../../../core/audit/audited.decorator';
import { Image } from '../../media/entities/image.entity';
import { Product } from './product.entity';

/** The product's gallery. The first image is the one shown in listings. */
@Entity('product_images')
@Audited({ entityType: 'product_image' })
@Index('ix_product_images_image', ['imageId'])
export class ProductImage {
  @PrimaryColumn({
    name: 'product_id',
    type: 'uuid',
    primaryKeyConstraintName: 'pk_product_images',
  })
  productId!: string;

  @PrimaryColumn({ name: 'image_id', type: 'uuid', primaryKeyConstraintName: 'pk_product_images' })
  imageId!: string;

  @ManyToOne(() => Product, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'product_id', foreignKeyConstraintName: 'fk_product_images_product' })
  product?: Product;

  @ManyToOne(() => Image, { onDelete: 'NO ACTION' })
  @JoinColumn({ name: 'image_id', foreignKeyConstraintName: 'fk_product_images_image' })
  image?: Image;

  @Column({ name: 'sort_order', type: 'integer', default: 0 })
  sortOrder!: number;
}
