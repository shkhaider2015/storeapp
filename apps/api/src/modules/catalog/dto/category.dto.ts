import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AttributeRole,
  AttributeType,
  CatalogLimits,
  CategoryStatus,
  FilterDisplay,
  Patterns,
} from '@storeapp/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import {
  MayBeOmitted,
  NullableTextField,
  OrderedIdsDto,
  ParentField,
  TextField,
  VersionDto,
  VersionField,
} from '../../../core/http/fields';
import { ImageDto } from '../../media/dto/image.dto';

export class CategoryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  parentId!: string | null;

  @ApiProperty({ description: '0 for a top-level category' })
  depth!: number;

  @ApiProperty({ example: 'mens-shirts' })
  slug!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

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

  @ApiProperty({ type: ImageDto, nullable: true })
  image!: ImageDto | null;

  @ApiProperty({ type: Boolean, nullable: true, description: 'Null = same as the parent' })
  isReturnable!: boolean | null;

  @ApiProperty({ description: 'After inheritance' })
  effectiveReturnable!: boolean;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ enum: Object.values(CategoryStatus) })
  status!: CategoryStatus;

  @ApiProperty({ description: 'Published and active, and so is every category above it' })
  visible!: boolean;

  @ApiProperty({ description: 'Every Urdu field needed to publish is filled' })
  urduComplete!: boolean;

  @ApiProperty()
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

/** Fields create and update share. */
class CategoryTextsDto {
  @NullableTextField(CatalogLimits.NAME_MAX)
  nameUr?: string | null;

  @NullableTextField(CatalogLimits.CATEGORY_DESCRIPTION_MAX, 'Plain text')
  descriptionEn?: string | null;

  @NullableTextField(CatalogLimits.CATEGORY_DESCRIPTION_MAX, 'Plain text')
  descriptionUr?: string | null;

  @NullableTextField(CatalogLimits.SEO_TITLE_MAX)
  seoTitleEn?: string | null;

  @NullableTextField(CatalogLimits.SEO_TITLE_MAX)
  seoTitleUr?: string | null;

  @NullableTextField(CatalogLimits.SEO_DESCRIPTION_MAX)
  seoDescriptionEn?: string | null;

  @NullableTextField(CatalogLimits.SEO_DESCRIPTION_MAX)
  seoDescriptionUr?: string | null;

  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'An uploaded CATEGORY image; it may still be processing. Null removes it',
  })
  @IsOptional()
  @IsUUID()
  imageId?: string | null;

  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    description: 'Null = same as the parent. A top-level category needs a value (default true)',
  })
  @IsOptional()
  @IsBoolean()
  isReturnable?: boolean | null;

  @ApiPropertyOptional({ default: true })
  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateCategoryDto extends CategoryTextsDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;

  @ApiProperty({ example: 'mens-shirts', maxLength: CatalogLimits.SLUG_MAX })
  @Matches(Patterns.SLUG, { message: 'slug must be lower-case words joined by hyphens' })
  @MaxLength(CatalogLimits.SLUG_MAX)
  slug!: string;

  @TextField(CatalogLimits.NAME_MAX)
  nameEn!: string;
}

export class UpdateCategoryDto extends CategoryTextsDto {
  @VersionField()
  version!: number;

  @ApiPropertyOptional({ example: 'mens-shirts', maxLength: CatalogLimits.SLUG_MAX })
  @MayBeOmitted()
  @Matches(Patterns.SLUG, { message: 'slug must be lower-case words joined by hyphens' })
  @MaxLength(CatalogLimits.SLUG_MAX)
  slug?: string;

  @TextField(CatalogLimits.NAME_MAX, { optional: true })
  nameEn?: string;
}

export class MoveCategoryDto extends VersionDto {
  @ParentField()
  parentId!: string | null;
}

export class ReorderCategoriesDto extends OrderedIdsDto {
  @ParentField()
  parentId!: string | null;
}

export class AssignedAttributeDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'size' })
  code!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ enum: Object.values(AttributeType) })
  type!: AttributeType;

  @ApiProperty({ type: String, nullable: true })
  unit!: string | null;

  @ApiProperty({ enum: Object.values(FilterDisplay) })
  filterDisplay!: FilterDisplay;

  @ApiProperty()
  isActive!: boolean;
}

export class CategoryAttributeDto {
  @ApiProperty({ type: AssignedAttributeDto })
  attribute!: AssignedAttributeDto;

  @ApiProperty({ enum: Object.values(AttributeRole) })
  role!: AttributeRole;

  @ApiProperty()
  isRequired!: boolean;

  @ApiProperty()
  isFilterable!: boolean;
}

export class CategoryRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;
}

export class InheritedCategoryAttributeDto extends CategoryAttributeDto {
  @ApiProperty({ type: CategoryRefDto, description: 'The category that assigns it' })
  from!: CategoryRefDto;
}

export class CategoryAttributesDto {
  @ApiProperty({ description: 'The category\u2019s version; send it with PUT' })
  version!: number;

  @ApiProperty({ type: [CategoryAttributeDto], description: 'Assigned to this category' })
  own!: CategoryAttributeDto[];

  @ApiProperty({
    type: [InheritedCategoryAttributeDto],
    description: 'From the categories above it. An `own` entry for the same attribute wins',
  })
  inherited!: InheritedCategoryAttributeDto[];
}

export class AssignAttributeDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  attributeId!: string;

  @ApiProperty({
    enum: Object.values(AttributeRole),
    description: 'Must match the role used above and below this category. TEXT: SPECIFICATION only',
  })
  @IsIn(Object.values(AttributeRole))
  role!: AttributeRole;

  @ApiProperty({ description: 'Needed before a product can be published' })
  @IsBoolean()
  isRequired!: boolean;

  @ApiProperty({ description: 'Offer it as a storefront filter' })
  @IsBoolean()
  isFilterable!: boolean;
}

export class ReplaceCategoryAttributesDto extends VersionDto {
  @ApiProperty({ type: [AssignAttributeDto], description: 'All own attributes, in order' })
  @IsArray()
  @ArrayMaxSize(CatalogLimits.CATEGORY_ATTRIBUTES_MAX)
  @ArrayUnique((a: AssignAttributeDto | null) => a?.attributeId)
  @ValidateNested({ each: true })
  @Type(() => AssignAttributeDto)
  attributes!: AssignAttributeDto[];
}
