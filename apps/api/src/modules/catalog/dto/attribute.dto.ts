import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttributeType, CatalogLimits, FilterDisplay, Patterns } from '@storeapp/shared';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, Matches, Max, Min } from 'class-validator';
import {
  MayBeOmitted,
  NullableTextField,
  TextField,
  VersionField,
} from '../../../core/http/fields';
import { AssignedAttributeDto } from './category.dto';

export class AttributeDto extends AssignedAttributeDto {
  @ApiProperty({ description: 'Order where attributes are listed together' })
  sortOrder!: number;

  @ApiProperty()
  valueCount!: number;

  @ApiProperty({ description: 'Categories that assign it directly' })
  categoryCount!: number;

  @ApiProperty()
  version!: number;

  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: String, format: 'date-time' })
  updatedAt!: Date;
}

class AttributeFieldsDto {
  @NullableTextField(CatalogLimits.NAME_MAX, 'Needed while the attribute is active')
  nameUr?: string | null;

  @NullableTextField(CatalogLimits.ATTRIBUTE_UNIT_MAX, 'NUMBER only, e.g. `ml`')
  unit?: string | null;

  @ApiPropertyOptional({
    enum: Object.values(FilterDisplay),
    description:
      'SELECT: CHECKBOX, NONE. COLOR_SWATCH: SWATCH, CHECKBOX, NONE. ' +
      'NUMBER: CHECKBOX, RANGE, NONE. TEXT: NONE. Default: the first of these',
  })
  @MayBeOmitted()
  @IsIn(Object.values(FilterDisplay))
  filterDisplay?: FilterDisplay;

  @ApiPropertyOptional({ minimum: 0, maximum: CatalogLimits.SORT_ORDER_MAX })
  @MayBeOmitted()
  @IsInt()
  @Min(0)
  @Max(CatalogLimits.SORT_ORDER_MAX)
  sortOrder?: number;

  @ApiPropertyOptional({ description: 'Default false. Active needs the Urdu name' })
  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateAttributeDto extends AttributeFieldsDto {
  @ApiProperty({ example: 'bottle_type', pattern: Patterns.ATTRIBUTE_CODE.source })
  @Matches(Patterns.ATTRIBUTE_CODE, { message: 'code must be lower_snake_case' })
  code!: string;

  @ApiProperty({ enum: Object.values(AttributeType) })
  @IsIn(Object.values(AttributeType))
  type!: AttributeType;

  @TextField(CatalogLimits.NAME_MAX)
  nameEn!: string;
}

export class UpdateAttributeDto extends AttributeFieldsDto {
  @VersionField()
  version!: number;

  @TextField(CatalogLimits.NAME_MAX, { optional: true })
  nameEn?: string;
}

export class AttributeValueDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ example: 'navy-blue' })
  code!: string;

  @ApiProperty()
  labelEn!: string;

  @ApiProperty({ type: String, nullable: true })
  labelUr!: string | null;

  @ApiProperty({ type: String, nullable: true, example: '#1F2A44' })
  colorHex!: string | null;

  @ApiProperty({ type: Number, nullable: true, example: 50 })
  numericValue!: number | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty()
  version!: number;
}

export class CreateAttributeValueDto {
  @ApiPropertyOptional({
    example: 'navy-blue',
    pattern: Patterns.ATTRIBUTE_VALUE_CODE.source,
    description: 'Required, except for NUMBER attributes (made from the number)',
  })
  @MayBeOmitted()
  @Matches(Patterns.ATTRIBUTE_VALUE_CODE, { message: 'code must be lower-case letters or digits' })
  code?: string;

  @TextField(CatalogLimits.VALUE_LABEL_MAX, { optional: true })
  labelEn?: string;

  @NullableTextField(CatalogLimits.VALUE_LABEL_MAX, 'Needed while the value is active')
  labelUr?: string | null;

  @ApiPropertyOptional({ type: String, nullable: true, description: 'COLOR_SWATCH: required' })
  @IsOptional()
  @Matches(Patterns.HEX_COLOR, { message: 'colorHex must be #RRGGBB' })
  colorHex?: string | null;

  @ApiPropertyOptional({ minimum: 0, description: 'NUMBER: required' })
  @MayBeOmitted()
  @IsNumber({ maxDecimalPlaces: CatalogLimits.NUMERIC_VALUE_DECIMALS })
  @Min(0)
  @Max(CatalogLimits.NUMERIC_VALUE_MAX)
  numericValue?: number;

  @ApiPropertyOptional({ description: 'Default false. Active needs the Urdu label' })
  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateAttributeValueDto {
  @VersionField()
  version!: number;

  @TextField(CatalogLimits.VALUE_LABEL_MAX, { optional: true })
  labelEn?: string;

  @NullableTextField(CatalogLimits.VALUE_LABEL_MAX, 'Needed while the value is active')
  labelUr?: string | null;

  @ApiPropertyOptional({ description: 'COLOR_SWATCH only' })
  @MayBeOmitted()
  @Matches(Patterns.HEX_COLOR, { message: 'colorHex must be #RRGGBB' })
  colorHex?: string;

  @ApiPropertyOptional()
  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;
}
