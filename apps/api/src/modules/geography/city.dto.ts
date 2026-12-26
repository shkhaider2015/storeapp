import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Limits, Province, ShippingLimits } from '@storeapp/shared';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  isUUID,
  IsUUID,
  MaxLength,
  MinLength,
  ValidateBy,
} from 'class-validator';
import { MayBeOmitted, TextField, VersionField } from '../../core/http/fields';
import { PageQueryDto } from '../../core/http/page-query.dto';
import { type City } from './entities/city.entity';

export class CityDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty()
  nameUr!: string;

  @ApiProperty({ enum: Province, enumName: 'Province' })
  province!: Province;
}

export function toCityDto({ id, nameEn, nameUr, province }: City): CityDto {
  return { id, nameEn, nameUr, province };
}

export class CityZoneDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class AdminCityDto extends CityDto {
  @ApiProperty({ type: CityZoneDto, nullable: true, description: 'Null = the default fee' })
  shippingZone!: CityZoneDto | null;

  @ApiProperty({ description: 'False: customers cannot choose it' })
  isActive!: boolean;

  @ApiProperty({ type: [String], description: 'Other spellings, to match courier city lists' })
  aliases!: string[];

  @ApiProperty()
  version!: number;
}

export function toAdminCityDto(city: City): AdminCityDto {
  const zone = city.shippingZone;
  return {
    ...toCityDto(city),
    shippingZone: zone ? { id: zone.id, name: zone.name } : null,
    isActive: city.isActive,
    aliases: city.aliases,
    version: city.version,
  };
}

/** Cities without a zone, in the `zoneId` filter. */
export const NO_ZONE = 'none';

export class CityListQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ maxLength: Limits.SEARCH_MAX, description: 'Name or other spelling' })
  @IsOptional()
  @IsString()
  @MaxLength(Limits.SEARCH_MAX)
  search?: string;

  @ApiPropertyOptional({ enum: Province, enumName: 'Province' })
  @IsOptional()
  @IsIn(Object.values(Province))
  province?: Province;

  @ApiPropertyOptional({ description: `A zone id, or \`${NO_ZONE}\` for cities without one` })
  @IsOptional()
  @ValidateBy({
    name: 'isZoneFilter',
    validator: {
      validate: (value: unknown) => value === NO_ZONE || isUUID(value),
      defaultMessage: () => `zoneId must be a UUID or "${NO_ZONE}"`,
    },
  })
  zoneId?: string;
}

const trimAll = ({ value }: { value: unknown }) =>
  Array.isArray(value) ? value.map((v: unknown) => (typeof v === 'string' ? v.trim() : v)) : value;

class CityOptionsDto {
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  shippingZoneId?: string | null;

  @ApiPropertyOptional({ default: true })
  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({ type: [String], maxItems: ShippingLimits.CITY_ALIASES_MAX })
  @MayBeOmitted()
  @Transform(trimAll)
  @IsArray()
  @ArrayMaxSize(ShippingLimits.CITY_ALIASES_MAX)
  @ArrayUnique()
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(ShippingLimits.CITY_NAME_MAX, { each: true })
  aliases?: string[];
}

export class CreateCityDto extends CityOptionsDto {
  @TextField(ShippingLimits.CITY_NAME_MAX)
  nameEn!: string;

  @TextField(ShippingLimits.CITY_NAME_MAX)
  nameUr!: string;

  @ApiProperty({ enum: Province, enumName: 'Province' })
  @IsIn(Object.values(Province))
  province!: Province;
}

export class UpdateCityDto extends CityOptionsDto {
  @VersionField()
  version!: number;

  @TextField(ShippingLimits.CITY_NAME_MAX, { optional: true })
  nameEn?: string;

  @TextField(ShippingLimits.CITY_NAME_MAX, { optional: true })
  nameUr?: string;

  @ApiPropertyOptional({ enum: Province, enumName: 'Province' })
  @MayBeOmitted()
  @IsIn(Object.values(Province))
  province?: Province;
}
