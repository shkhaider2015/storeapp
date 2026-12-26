import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ShippingLimits } from '@storeapp/shared';
import { IsBoolean } from 'class-validator';
import {
  IdListField,
  IntField,
  MayBeOmitted,
  TextField,
  VersionField,
} from '../../../core/http/fields';
import { CityDto, toCityDto } from '../../geography/city.dto';
import { type ShippingZoneView } from '../services/shipping-zones.service';

const L = ShippingLimits;
const FEE = 'Paisa; 0 = free';
const THRESHOLD = 'Paisa: orders from this amount ship free. Null = the store\u2019s threshold';
const CITIES = 'Every city of the zone. Cities of another zone move to this one';

export class ShippingZoneDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ description: 'For staff; customers see only the fee' })
  name!: string;

  @ApiProperty({ type: 'integer', description: FEE })
  fee!: number;

  @ApiProperty({ type: 'integer', nullable: true, description: THRESHOLD })
  freeShippingThreshold!: number | null;

  @ApiProperty({ description: 'False: its cities pay the default fee' })
  isActive!: boolean;

  @ApiProperty({ type: [CityDto], description: 'Inactive ones too' })
  cities!: CityDto[];

  @ApiProperty()
  version!: number;
}

export function toShippingZoneDto({ zone, cities }: ShippingZoneView): ShippingZoneDto {
  const { id, name, fee, freeShippingThreshold, isActive, version } = zone;
  return { id, name, fee, freeShippingThreshold, isActive, cities: cities.map(toCityDto), version };
}

class ZoneOptionsDto {
  @IntField({
    min: 0,
    max: L.FREE_THRESHOLD_MAX,
    optional: true,
    nullable: true,
    description: THRESHOLD,
  })
  freeShippingThreshold?: number | null;

  @ApiPropertyOptional({ default: true })
  @MayBeOmitted()
  @IsBoolean()
  isActive?: boolean;

  @IdListField(L.ZONE_CITIES_MAX, CITIES)
  cityIds?: string[];
}

export class CreateShippingZoneDto extends ZoneOptionsDto {
  @TextField(L.ZONE_NAME_MAX)
  name!: string;

  @IntField({ min: 0, max: L.FEE_MAX, description: FEE })
  fee!: number;
}

export class UpdateShippingZoneDto extends ZoneOptionsDto {
  @VersionField()
  version!: number;

  @TextField(L.ZONE_NAME_MAX, { optional: true })
  name?: string;

  @IntField({ min: 0, max: L.FEE_MAX, optional: true, description: FEE })
  fee?: number;
}
