import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CatalogLimits,
  InventoryLimits,
  Limits,
  Patterns,
  ProductIssueCode,
  ProductLimits,
  ProductStatus,
  SettingsLimits,
  StockLevel,
  VariantStatus,
} from '@storeapp/shared';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  MayBeOmitted,
  NullableTextField,
  TextField,
  VersionDto,
  VersionField,
} from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { ImageDto } from '../../media/dto/image.dto';
import { AssignedAttributeDto, CategoryRefDto } from './category.dto';

// --- Fields used more than once ---

const Slug = () =>
  applyDecorators(
    Matches(Patterns.SLUG, { message: 'slug must be lower-case words joined by hyphens' }),
    MaxLength(CatalogLimits.SLUG_MAX),
  );

const upperCase = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const SkuField = (description?: string) =>
  applyDecorators(
    ApiPropertyOptional({ example: 'LINEN-KURTA-NAVY-M', description }),
    MayBeOmitted(),
    Transform(upperCase),
    Matches(Patterns.SKU, { message: 'sku must be letters and digits joined by - _ . or /' }),
    MaxLength(ProductLimits.SKU_MAX),
  );

const BarcodeField = () =>
  applyDecorators(
    ApiPropertyOptional({ type: String, nullable: true, example: '8961234567890' }),
    IsOptional(),
    Matches(Patterns.BARCODE, { message: 'barcode must be 4 to 48 letters, digits or hyphens' }),
  );

const PriceRules = () => applyDecorators(IsInt(), Min(1), Max(ProductLimits.PRICE_MAX));

const CompareAtPriceField = () =>
  applyDecorators(
    ApiPropertyOptional({
      type: Number,
      nullable: true,
      description: 'The crossed-out old price, in paisa. Higher than the price',
    }),
    IsOptional(),
    PriceRules(),
  );

const WeightField = () =>
  applyDecorators(
    ApiPropertyOptional({ type: Number, nullable: true, minimum: 1 }),
    IsOptional(),
    IsInt(),
    Min(1),
    Max(ProductLimits.WEIGHT_GRAMS_MAX),
  );

/** Distinct ids, at most `max`. */
const IdList = (max: number, min = 0) =>
  applyDecorators(
    IsArray(),
    ArrayMinSize(min),
    ArrayMaxSize(max),
    ArrayUnique(),
    IsUUID(undefined, { each: true }),
  );

// --- Responses ---

export class ProductIssueDto {
  @ApiProperty({ enum: Object.values(ProductIssueCode) })
  code!: ProductIssueCode;

  @ApiProperty({ type: String, nullable: true, example: 'nameUr' })
  field!: string | null;

  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  attributeId!: string | null;
}

export class ProductSpecificationDto {
  @ApiProperty({ format: 'uuid' })
  attributeId!: string;

  @ApiProperty({ type: [String], description: 'SELECT and COLOR_SWATCH' })
  valueIds!: string[];

  @ApiProperty({ type: String, nullable: true, description: 'TEXT' })
  textEn!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'TEXT' })
  textUr!: string | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'NUMBER, in the attribute\u2019s unit',
  })
  numberValue!: number | null;
}

export class VariantValueDto {
  @ApiProperty({ format: 'uuid' })
  attributeId!: string;

  @ApiProperty({ format: 'uuid' })
  valueId!: string;

  @ApiProperty({ example: 'Navy' })
  labelEn!: string;

  @ApiProperty({ type: String, nullable: true })
  labelUr!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '#1F2A44' })
  colorHex!: string | null;
}

export class ProductVariantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'LINEN-KURTA-NAVY-M' })
  sku!: string;

  @ApiProperty({ type: String, nullable: true })
  barcode!: string | null;

  @ApiProperty({ type: [VariantValueDto], description: 'In the order of the axes' })
  values!: VariantValueDto[];

  @ApiProperty({ description: 'In paisa' })
  price!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'In paisa' })
  compareAtPrice!: number | null;

  @ApiProperty({ description: 'Quantity that can be sold. Changed through /admin/inventory' })
  stock!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Null = the store default' })
  lowStockThreshold!: number | null;

  @ApiProperty({ type: Number, nullable: true })
  weightGrams!: number | null;

  @ApiProperty({ enum: Object.values(VariantStatus) })
  status!: VariantStatus;

  @ApiProperty({ type: [String], description: 'Gallery images that show it, in order' })
  imageIds!: string[];

  @ApiProperty()
  version!: number;
}

export class ProductDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'linen-kurta' })
  slug!: string;

  @ApiProperty({ format: 'uuid', description: 'Decides which attributes it has' })
  primaryCategoryId!: string;

  @ApiProperty({ type: [String], description: 'Other categories that list it' })
  categoryIds!: string[];

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ type: String, nullable: true })
  shortDescriptionEn!: string | null;

  @ApiProperty({ type: String, nullable: true })
  shortDescriptionUr!: string | null;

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

  @ApiProperty({ enum: Object.values(ProductStatus) })
  status!: ProductStatus;

  @ApiProperty({ description: 'No Urdu text is missing' })
  urduComplete!: boolean;

  @ApiProperty({ type: [ProductIssueDto], description: 'Left to do before publishing' })
  issues!: ProductIssueDto[];

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  publishedAt!: Date | null;

  @ApiProperty()
  isFeatured!: boolean;

  @ApiProperty({ type: Boolean, nullable: true, description: 'Null = same as the category' })
  isReturnable!: boolean | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Lowest active price, in paisa' })
  minPrice!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'Highest active price, in paisa' })
  maxPrice!: number | null;

  @ApiProperty({ description: 'Some active variant has stock' })
  hasStock!: boolean;

  @ApiProperty({ type: [AssignedAttributeDto], description: 'What the variants differ in' })
  axes!: AssignedAttributeDto[];

  @ApiProperty({ type: [ProductSpecificationDto] })
  specifications!: ProductSpecificationDto[];

  @ApiProperty({ type: [ImageDto], description: 'The first one is shown in listings' })
  images!: ImageDto[];

  @ApiProperty({ type: [ProductVariantDto] })
  variants!: ProductVariantDto[];

  @ApiProperty()
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class ProductSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ enum: Object.values(ProductStatus) })
  status!: ProductStatus;

  @ApiProperty()
  urduComplete!: boolean;

  @ApiProperty()
  isFeatured!: boolean;

  @ApiProperty({ type: CategoryRefDto })
  category!: CategoryRefDto;

  @ApiProperty({ type: ImageDto, nullable: true })
  image!: ImageDto | null;

  @ApiProperty({ type: Number, nullable: true, description: 'In paisa' })
  minPrice!: number | null;

  @ApiProperty({ type: Number, nullable: true, description: 'In paisa' })
  maxPrice!: number | null;

  @ApiProperty()
  variantCount!: number;

  @ApiProperty({ description: 'Of all variants together' })
  stock!: number;

  @ApiProperty({
    enum: Object.values(StockLevel),
    nullable: true,
    description: 'LOW when any active variant is low or sold out; null without active variants',
  })
  stockLevel!: StockLevel | null;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

export class CombinationPreviewDto {
  @ApiProperty({ type: [VariantValueDto] })
  values!: VariantValueDto[];

  @ApiProperty({ description: 'A free SKU made from the slug and the values' })
  sku!: string;

  @ApiProperty({
    type: String,
    format: 'uuid',
    nullable: true,
    description: 'The variant that already has this combination',
  })
  existingVariantId!: string | null;
}

// --- Requests ---

export class ProductListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ description: 'Part of a name, slug or SKU' })
  @IsOptional()
  @IsString()
  @MaxLength(Limits.SEARCH_MAX)
  search?: string;

  @ApiPropertyOptional({ enum: Object.values(ProductStatus) })
  @IsOptional()
  @IsIn(Object.values(ProductStatus))
  status?: ProductStatus;

  @ApiPropertyOptional({ format: 'uuid', description: 'With everything below it' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ description: 'true: some Urdu text is missing; false: none is' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  missingUrdu?: boolean;

  @ApiPropertyOptional({ enum: Object.values(StockLevel) })
  @IsOptional()
  @IsIn(Object.values(StockLevel))
  stock?: StockLevel;
}

class ProductContentDto {
  @NullableTextField(ProductLimits.NAME_MAX, 'Needed to publish')
  nameUr?: string | null;

  @NullableTextField(ProductLimits.SHORT_DESCRIPTION_MAX, 'Plain text')
  shortDescriptionEn?: string | null;

  @NullableTextField(ProductLimits.SHORT_DESCRIPTION_MAX, 'Plain text')
  shortDescriptionUr?: string | null;

  @NullableTextField(ProductLimits.DESCRIPTION_MAX, 'Plain text')
  descriptionEn?: string | null;

  @NullableTextField(ProductLimits.DESCRIPTION_MAX, 'Plain text')
  descriptionUr?: string | null;

  @NullableTextField(CatalogLimits.SEO_TITLE_MAX)
  seoTitleEn?: string | null;

  @NullableTextField(CatalogLimits.SEO_TITLE_MAX)
  seoTitleUr?: string | null;

  @NullableTextField(CatalogLimits.SEO_DESCRIPTION_MAX)
  seoDescriptionEn?: string | null;

  @NullableTextField(CatalogLimits.SEO_DESCRIPTION_MAX)
  seoDescriptionUr?: string | null;

  @ApiPropertyOptional({ type: [String], description: 'Other categories that list it' })
  @MayBeOmitted()
  @IdList(ProductLimits.EXTRA_CATEGORIES_MAX)
  categoryIds?: string[];

  @ApiPropertyOptional({ description: 'A new product is not, unless this says so' })
  @MayBeOmitted()
  @IsBoolean()
  isFeatured?: boolean;

  @ApiPropertyOptional({ type: Boolean, nullable: true, description: 'Null = as the category' })
  @IsOptional()
  @IsBoolean()
  isReturnable?: boolean | null;
}

export class CreateProductDto extends ProductContentDto {
  @ApiProperty({ example: 'linen-kurta', maxLength: CatalogLimits.SLUG_MAX })
  @Slug()
  slug!: string;

  @ApiProperty({ format: 'uuid', description: 'A category without subcategories' })
  @IsUUID()
  primaryCategoryId!: string;

  @TextField(ProductLimits.NAME_MAX)
  nameEn!: string;
}

export class UpdateProductDto extends ProductContentDto {
  @VersionField()
  version!: number;

  @ApiPropertyOptional({ example: 'linen-kurta', maxLength: CatalogLimits.SLUG_MAX })
  @MayBeOmitted()
  @Slug()
  slug?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Specifications the new category does not have are removed',
  })
  @MayBeOmitted()
  @IsUUID()
  primaryCategoryId?: string;

  @TextField(ProductLimits.NAME_MAX, { optional: true })
  nameEn?: string;
}

export class SpecificationInputDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  attributeId!: string;

  @ApiPropertyOptional({ type: [String], description: 'SELECT and COLOR_SWATCH' })
  @MayBeOmitted()
  @IdList(ProductLimits.SPECIFICATION_VALUES_MAX)
  valueIds?: string[];

  @NullableTextField(ProductLimits.SPECIFICATION_TEXT_MAX, 'TEXT')
  textEn?: string | null;

  @NullableTextField(ProductLimits.SPECIFICATION_TEXT_MAX, 'TEXT; needed to publish')
  textUr?: string | null;

  @ApiPropertyOptional({ type: Number, nullable: true, minimum: 0, description: 'NUMBER' })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: CatalogLimits.NUMERIC_VALUE_DECIMALS })
  @Min(0)
  @Max(CatalogLimits.NUMERIC_VALUE_MAX)
  numberValue?: number | null;
}

export class ReplaceSpecificationsDto extends VersionDto {
  @ApiProperty({ type: [SpecificationInputDto], description: 'All of them; one per attribute' })
  @IsArray()
  @ArrayMaxSize(ProductLimits.SPECIFICATIONS_MAX)
  @ArrayUnique((s: SpecificationInputDto | null) => s?.attributeId)
  @ValidateNested({ each: true })
  @Type(() => SpecificationInputDto)
  specifications!: SpecificationInputDto[];
}

export class ReplaceAxesDto extends VersionDto {
  @ApiProperty({ type: [String], description: 'Variant attributes, in display order' })
  @IdList(ProductLimits.AXES_MAX)
  attributeIds!: string[];
}

export class AxisSelectionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  attributeId!: string;

  @ApiProperty({ type: [String] })
  @IdList(ProductLimits.VARIANTS_MAX, 1)
  valueIds!: string[];
}

export class PreviewVariantsDto {
  @ApiProperty({
    type: [AxisSelectionDto],
    description: 'The values to combine, for every axis; empty for a product without axes',
  })
  @IsArray()
  @ArrayMaxSize(ProductLimits.AXES_MAX)
  @ArrayUnique((s: AxisSelectionDto | null) => s?.attributeId)
  @ValidateNested({ each: true })
  @Type(() => AxisSelectionDto)
  selections!: AxisSelectionDto[];
}

export class NewVariantDto {
  @ApiProperty({ type: [String], description: 'One value per axis' })
  @IdList(ProductLimits.AXES_MAX)
  valueIds!: string[];

  @SkuField('Default: made from the slug and the values')
  sku?: string;

  @BarcodeField()
  barcode?: string | null;

  @ApiProperty({ minimum: 1, maximum: ProductLimits.PRICE_MAX, description: 'In paisa' })
  @PriceRules()
  price!: number;

  @CompareAtPriceField()
  compareAtPrice?: number | null;

  @WeightField()
  weightGrams?: number | null;

  @ApiPropertyOptional({ minimum: 0, description: 'Opening stock; needs `inventory.adjust`' })
  @MayBeOmitted()
  @IsInt()
  @Min(0)
  @Max(InventoryLimits.QUANTITY_MAX)
  stock?: number;
}

export class GenerateVariantsDto {
  @ApiProperty({ type: [NewVariantDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ProductLimits.VARIANTS_MAX)
  @ValidateNested({ each: true })
  @Type(() => NewVariantDto)
  combinations!: NewVariantDto[];
}

class VariantChangesDto {
  @ApiPropertyOptional({ minimum: 1, maximum: ProductLimits.PRICE_MAX, description: 'In paisa' })
  @MayBeOmitted()
  @PriceRules()
  price?: number;

  @CompareAtPriceField()
  compareAtPrice?: number | null;

  @WeightField()
  weightGrams?: number | null;

  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    description: 'Null = the store default',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(SettingsLimits.LOW_STOCK_MAX)
  lowStockThreshold?: number | null;

  @ApiPropertyOptional({ enum: Object.values(VariantStatus) })
  @MayBeOmitted()
  @IsIn(Object.values(VariantStatus))
  status?: VariantStatus;
}

export class UpdateVariantDto extends VariantChangesDto {
  @VersionField()
  version!: number;

  @SkuField()
  sku?: string;

  @BarcodeField()
  barcode?: string | null;
}

export class VariantRefDto extends VersionDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  id!: string;
}

export class BulkUpdateVariantsDto extends VariantChangesDto {
  @ApiProperty({ type: [VariantRefDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(ProductLimits.VARIANTS_MAX)
  @ArrayUnique((v: VariantRefDto | null) => v?.id)
  @ValidateNested({ each: true })
  @Type(() => VariantRefDto)
  variants!: VariantRefDto[];
}

export class ReplaceProductImagesDto extends VersionDto {
  @ApiProperty({
    type: [String],
    description: 'Uploaded CATALOG images, in order; the first is shown in listings',
  })
  @IdList(ProductLimits.IMAGES_MAX)
  imageIds!: string[];
}

export class ReplaceVariantImagesDto extends VersionDto {
  @ApiProperty({ type: [String], description: 'Images of the product\u2019s gallery, in order' })
  @IdList(ProductLimits.VARIANT_IMAGES_MAX)
  imageIds!: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Also set them on every variant that shares this value, e.g. the same colour',
  })
  @MayBeOmitted()
  @IsUUID()
  sameValueId?: string;
}
