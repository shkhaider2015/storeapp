import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CourierCode,
  CourierLimits,
  CoverageOverride,
  Limits,
  Province,
  Serviceability,
  serviceability,
} from '@storeapp/shared';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';
import { NullableTextField } from '../../../core/http/fields';
import { PageQueryDto } from '../../../core/http/page-query.dto';
import { type CoverageRow } from '../services/courier-coverage.service';
import { type CourierOption, type CourierView } from '../services/couriers.service';

export class CourierCapabilitiesDto {
  @ApiProperty() bookingUpdate!: boolean;
  @ApiProperty() reattempt!: boolean;
  @ApiProperty() reversePickup!: boolean;
  @ApiProperty() codSettlementApi!: boolean;
  @ApiProperty() webhooks!: boolean;
  @ApiProperty() bulkTracking!: boolean;
}

export class CourierDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ enum: CourierCode, enumName: 'CourierCode' })
  code!: CourierCode;

  @ApiProperty()
  name!: string;

  @ApiProperty({ description: 'Switched on by SUPER_ADMIN' })
  isActive!: boolean;

  @ApiProperty({ description: 'Its provider has credentials' })
  configured!: boolean;

  @ApiProperty({ description: 'Active and configured: offered when confirming orders' })
  available!: boolean;

  @ApiProperty({ type: CourierCapabilitiesDto })
  capabilities!: CourierCapabilitiesDto;
}

export function toCourierDto({ courier, ...view }: CourierView): CourierDto {
  return {
    id: courier.id,
    code: courier.code,
    name: courier.name,
    isActive: courier.isActive,
    configured: view.configured,
    available: view.available,
    capabilities: view.capabilities,
  };
}

/** One courier for one order: can it take it there? */
export class CourierOptionDto extends CourierDto {
  @ApiProperty({ enum: Serviceability, enumName: 'Serviceability' })
  serviceability!: Serviceability;

  @ApiProperty({ enum: CoverageOverride, enumName: 'CoverageOverride', nullable: true })
  override!: CoverageOverride | null;

  @ApiProperty({ type: String, nullable: true, description: 'Why staff set the override' })
  overrideReason!: string | null;
}

export function toCourierOptionDto(option: CourierOption): CourierOptionDto {
  return {
    ...toCourierDto(option),
    serviceability: option.serviceability,
    override: option.coverage?.adminOverride ?? null,
    overrideReason: option.coverage?.overrideReason ?? null,
  };
}

export class CoverageQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ maxLength: Limits.SEARCH_MAX, description: 'Part of the city name' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || undefined : value,
  )
  @IsString()
  @MaxLength(Limits.SEARCH_MAX)
  search?: string;

  @ApiPropertyOptional({ enum: [...Object.values(CoverageOverride), 'NONE'] })
  @IsOptional()
  @IsIn([...Object.values(CoverageOverride), 'NONE'])
  override?: CoverageOverride | 'NONE';

  @ApiPropertyOptional({ description: 'Served or not, after the override' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  served?: boolean;
}

export class SetCoverageOverrideDto {
  @ApiProperty({
    enum: CoverageOverride,
    enumName: 'CoverageOverride',
    nullable: true,
    description: 'Null clears it: the courier list decides again',
  })
  @ValidateIf((_dto, value) => value !== null)
  @IsIn(Object.values(CoverageOverride))
  override!: CoverageOverride | null;

  @NullableTextField(CourierLimits.OVERRIDE_REASON_MAX, 'Required with an override')
  reason: string | null = null;
}

export class CoverageCityDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  nameEn!: string;

  @ApiProperty()
  nameUr!: string;

  @ApiProperty({ enum: Province, enumName: 'Province' })
  province!: Province;

  @ApiProperty()
  isActive!: boolean;
}

export class CoverageRowDto {
  @ApiProperty({ type: CoverageCityDto })
  city!: CoverageCityDto;

  @ApiProperty({ type: String, nullable: true, description: 'As the courier calls it' })
  courierCityName!: string | null;

  @ApiProperty({ description: "On the courier's list at the last sync" })
  apiServiceable!: boolean;

  @ApiProperty()
  apiCodAvailable!: boolean;

  @ApiProperty({ enum: CoverageOverride, enumName: 'CoverageOverride', nullable: true })
  override!: CoverageOverride | null;

  @ApiProperty({ type: String, nullable: true })
  overrideReason!: string | null;

  @ApiProperty({ type: String, nullable: true, description: 'Staff member who set it' })
  overrideBy!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  overrideAt!: string | null;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  lastSyncedAt!: string | null;

  @ApiProperty({ enum: Serviceability, enumName: 'Serviceability', description: 'Paid online' })
  prepaid!: Serviceability;

  @ApiProperty({
    enum: Serviceability,
    enumName: 'Serviceability',
    description: 'Cash on delivery',
  })
  cod!: Serviceability;
}

export function toCoverageRowDto({ city, coverage }: CoverageRow): CoverageRowDto {
  return {
    city: {
      id: city.id,
      nameEn: city.nameEn,
      nameUr: city.nameUr,
      province: city.province,
      isActive: city.isActive,
    },
    courierCityName: coverage?.courierCityName ?? null,
    apiServiceable: coverage?.apiServiceable ?? false,
    apiCodAvailable: coverage?.apiCodAvailable ?? false,
    override: coverage?.adminOverride ?? null,
    overrideReason: coverage?.overrideReason ?? null,
    overrideBy: coverage?.overrider?.fullName ?? null,
    overrideAt: coverage?.overrideAt?.toISOString() ?? null,
    lastSyncedAt: coverage?.lastSyncedAt?.toISOString() ?? null,
    prepaid: serviceability(coverage, { cod: false }),
    cod: serviceability(coverage, { cod: true }),
  };
}
