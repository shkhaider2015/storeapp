import { ApiProperty } from '@nestjs/swagger';
import { StoreImageDto } from './store-image.dto';

export class StoreCategoryLinkDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'mens-shirts' })
  slug!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;
}

export class StoreCategoryDto extends StoreCategoryLinkDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Null = top level' })
  parentId!: string | null;

  @ApiProperty({ type: StoreImageDto, nullable: true })
  image!: StoreImageDto | null;
}

export class StoreCategoryDetailDto extends StoreCategoryDto {
  @ApiProperty({ type: String, nullable: true })
  descriptionEn!: string | null;

  @ApiProperty({ type: String, nullable: true })
  descriptionUr!: string | null;

  @ApiProperty({ type: String, nullable: true })
  seoTitleEn!: string | null;

  @ApiProperty({ type: String, nullable: true })
  seoTitleUr!: string | null;

  @ApiProperty({ type: String, nullable: true })
  seoDescriptionEn!: string | null;

  @ApiProperty({ type: String, nullable: true })
  seoDescriptionUr!: string | null;

  @ApiProperty({
    type: [StoreCategoryLinkDto],
    description: 'From the top level down to the parent; empty for a top-level category',
  })
  ancestors!: StoreCategoryLinkDto[];

  @ApiProperty({ type: [StoreCategoryDto], description: 'Direct subcategories, in display order' })
  children!: StoreCategoryDto[];
}
