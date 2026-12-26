import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  AttributeType,
  CatalogLimits,
  FilterDisplay,
  Limits,
  Patterns,
  ProductLimits,
  ProductSort,
  StorefrontLimits,
} from '@storeapp/shared';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { TextField } from '../../../core/http/fields';
import { StoreCategoryLinkDto } from './store-category.dto';
import { StoreImageDto } from './store-image.dto';

const FILTER_TEXT_MAX = StorefrontLimits.FILTER_VALUES_MAX * (CatalogLimits.CODE_MAX + 1);

@ValidatorConstraint({ name: 'attributeFilters' })
class AttributeFilters implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const entries = Object.entries(value);
    return (
      entries.length <= StorefrontLimits.FILTERS_MAX &&
      entries.every(
        ([code, text]) =>
          Patterns.ATTRIBUTE_CODE.test(code) &&
          typeof text === 'string' &&
          text.length <= FILTER_TEXT_MAX,
      )
    );
  }

  defaultMessage(): string {
    return 'filters must look like filters[color]=navy,red';
  }
}

const toBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

const PriceField = (description: string) => (target: object, key: string) => {
  ApiPropertyOptional({ type: Number, description, minimum: 0 })(target, key);
  IsOptional()(target, key);
  Type(() => Number)(target, key);
  IsInt()(target, key);
  Min(0)(target, key);
  Max(ProductLimits.PRICE_MAX)(target, key);
};

export class StoreProductsQueryDto {
  @ApiPropertyOptional({ description: 'Slug of a category; its subcategories count too' })
  @IsOptional()
  @IsString()
  @Matches(Patterns.SLUG)
  @MaxLength(CatalogLimits.SLUG_MAX)
  category?: string;

  @ApiPropertyOptional({ description: 'Search text, in English or Urdu' })
  @IsOptional()
  @TextField(Limits.SEARCH_MAX, { optional: true })
  q?: string;

  // Documented on the route: Swagger cannot describe a deepObject from a property.
  @IsOptional()
  @Validate(AttributeFilters)
  filters?: Record<string, string>;

  @PriceField('Lowest variant price, in paisa')
  priceMin?: number;

  @PriceField('Highest variant price, in paisa')
  priceMax?: number;

  @ApiPropertyOptional({ description: 'true: only what can be bought now' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  inStock?: boolean;

  @ApiPropertyOptional({ description: 'true: only featured products' })
  @IsOptional()
  @Transform(toBoolean)
  @IsBoolean()
  featured?: boolean;

  @ApiPropertyOptional({
    enum: Object.values(ProductSort),
    description: 'Default: relevance with a search text, else newest',
  })
  @IsOptional()
  @IsIn(Object.values(ProductSort))
  sort?: ProductSort;

  @ApiPropertyOptional({ minimum: 1, maximum: StorefrontLimits.PAGE_MAX, default: 1 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(StorefrontLimits.PAGE_MAX)
  page: number = 1;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: StorefrontLimits.PAGE_SIZE_MAX,
    default: StorefrontLimits.PAGE_SIZE_DEFAULT,
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(StorefrontLimits.PAGE_SIZE_MAX)
  pageSize: number = StorefrontLimits.PAGE_SIZE_DEFAULT;
}

export class StoreProductCardDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  slug!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ type: StoreImageDto, nullable: true })
  image!: StoreImageDto | null;

  @ApiProperty({ description: 'Lowest price, in paisa' })
  minPrice!: number;

  @ApiProperty({ description: 'Highest price, in paisa; the same as minPrice for one price' })
  maxPrice!: number;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Old price of the cheapest variant, in paisa',
  })
  compareAtPrice!: number | null;

  @ApiProperty({ description: 'False: sold out' })
  inStock!: boolean;
}

export class FacetValueDto {
  @ApiProperty({ description: 'Use it in filters[<attribute code>]', example: 'navy' })
  code!: string;

  @ApiProperty()
  labelEn!: string;

  @ApiProperty({ type: String, nullable: true })
  labelUr!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '#1F2A44' })
  colorHex!: string | null;

  @ApiProperty({ description: 'Products left when this value is chosen for the attribute' })
  count!: number;

  @ApiProperty()
  selected!: boolean;
}

export class NumberRangeDto {
  @ApiProperty()
  min!: number;

  @ApiProperty()
  max!: number;
}

export class FacetDto {
  @ApiProperty({ example: 'color' })
  code!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ enum: Object.values(AttributeType) })
  type!: AttributeType;

  @ApiProperty({ type: String, nullable: true, example: 'ml' })
  unit!: string | null;

  @ApiProperty({ enum: [FilterDisplay.CHECKBOX, FilterDisplay.SWATCH, FilterDisplay.RANGE] })
  display!: FilterDisplay;

  @ApiProperty({ type: [FacetValueDto], description: 'Empty for RANGE' })
  values!: FacetValueDto[];

  @ApiProperty({
    type: NumberRangeDto,
    nullable: true,
    description: 'RANGE only: the numbers there are. Filter with filters[<code>]=50-100',
  })
  range!: NumberRangeDto | null;
}

export class FacetsDto {
  @ApiProperty({
    type: [FacetDto],
    description:
      'In display order. Counts apply every other filter but not the one on the attribute itself',
  })
  attributes!: FacetDto[];

  @ApiProperty({ type: NumberRangeDto, nullable: true, description: 'In paisa' })
  price!: NumberRangeDto | null;

  @ApiProperty({ description: 'Products that can be bought now' })
  inStock!: number;
}

export class StoreProductListDto {
  @ApiProperty({ type: [StoreProductCardDto] })
  items!: StoreProductCardDto[];

  @ApiProperty()
  page!: number;

  @ApiProperty()
  pageSize!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty({ type: FacetsDto })
  facets!: FacetsDto;
}

export class StoreAxisValueDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty()
  labelEn!: string;

  @ApiProperty({ type: String, nullable: true })
  labelUr!: string | null;

  @ApiProperty({ type: String, nullable: true })
  colorHex!: string | null;
}

export class StoreAxisDto {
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

  @ApiProperty({ type: [StoreAxisValueDto], description: 'Only values some variant has' })
  values!: StoreAxisValueDto[];
}

export class StoreVariantDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  sku!: string;

  @ApiProperty({ description: 'In paisa' })
  price!: number;

  @ApiProperty({ type: Number, nullable: true, description: 'Old price, in paisa' })
  compareAtPrice!: number | null;

  @ApiProperty()
  inStock!: boolean;

  @ApiProperty({ type: [String], format: 'uuid', description: 'One value id per axis, in order' })
  valueIds!: string[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Ids from the gallery; may be empty',
  })
  imageIds!: string[];
}

export class StoreSpecificationTextDto {
  @ApiProperty()
  en!: string;

  @ApiProperty({ type: String, nullable: true })
  ur!: string | null;
}

export class StoreSpecificationDto {
  @ApiProperty({ example: 'fabric' })
  code!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty({ type: String, nullable: true })
  nameUr!: string | null;

  @ApiProperty({ type: String, nullable: true })
  unit!: string | null;

  @ApiProperty({ type: [StoreSpecificationTextDto] })
  values!: StoreSpecificationTextDto[];
}

export class StoreProductDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  slug!: string;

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

  @ApiProperty({
    type: [StoreCategoryLinkDto],
    description: 'From the top level down to the primary category',
  })
  breadcrumbs!: StoreCategoryLinkDto[];

  @ApiProperty({ type: [StoreImageDto], description: 'The first one is the main image' })
  images!: StoreImageDto[];

  @ApiProperty({ description: 'Lowest price, in paisa' })
  minPrice!: number;

  @ApiProperty({ description: 'Highest price, in paisa' })
  maxPrice!: number;

  @ApiProperty({ description: 'False: every variant is sold out' })
  inStock!: boolean;

  @ApiProperty()
  isReturnable!: boolean;

  @ApiProperty({ type: [StoreAxisDto], description: 'Empty for a product without choices' })
  axes!: StoreAxisDto[];

  @ApiProperty({ type: [StoreVariantDto], description: 'Active ones; at least one' })
  variants!: StoreVariantDto[];

  @ApiProperty({ type: [StoreSpecificationDto] })
  specifications!: StoreSpecificationDto[];

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class SuggestQueryDto {
  @TextField(Limits.SEARCH_MAX)
  q!: string;
}

export class SuggestionsDto {
  @ApiProperty({ type: [StoreCategoryLinkDto] })
  categories!: StoreCategoryLinkDto[];

  @ApiProperty({ type: [StoreProductCardDto] })
  products!: StoreProductCardDto[];
}

export class SitemapEntryDto {
  @ApiProperty()
  slug!: string;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: string;
}

export class SitemapDto {
  @ApiProperty({ type: [SitemapEntryDto] })
  categories!: SitemapEntryDto[];

  @ApiProperty({ type: [SitemapEntryDto] })
  products!: SitemapEntryDto[];
}
