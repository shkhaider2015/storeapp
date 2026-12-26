import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AddressLimits, Limits, Patterns } from '@storeapp/shared';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsUUID, Matches } from 'class-validator';
import { NullableTextField, PkMobileField, TextField } from '../../../core/http/fields';
import { CityDto, toCityDto } from '../../geography/city.dto';
import { type CustomerAddress } from '../entities/customer-address.entity';

export class AddressInputDto {
  @NullableTextField(AddressLimits.LABEL_MAX, 'The customer\u2019s name for it, e.g. "Home"')
  label: string | null = null;

  @TextField(Limits.PERSON_NAME_MAX)
  fullName!: string;

  @PkMobileField()
  phoneE164!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  cityId!: string;

  @NullableTextField(AddressLimits.AREA_MAX)
  area: string | null = null;

  @TextField(AddressLimits.LINE_MAX)
  addressLine1!: string;

  @NullableTextField(AddressLimits.LINE_MAX)
  addressLine2: string | null = null;

  @NullableTextField(AddressLimits.LANDMARK_MAX)
  landmark: string | null = null;

  @ApiPropertyOptional({ type: String, nullable: true, example: '54000' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() || null : value,
  )
  @Matches(Patterns.POSTAL_CODE)
  postalCode: string | null = null;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isDefault: boolean = false;
}

export class AddressDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ type: String, nullable: true })
  label!: string | null;

  @ApiProperty()
  fullName!: string;

  @ApiProperty({ example: '+923001234567' })
  phoneE164!: string;

  @ApiProperty({ type: CityDto })
  city!: CityDto;

  @ApiProperty({ type: String, nullable: true })
  area!: string | null;

  @ApiProperty()
  addressLine1!: string;

  @ApiProperty({ type: String, nullable: true })
  addressLine2!: string | null;

  @ApiProperty({ type: String, nullable: true })
  landmark!: string | null;

  @ApiProperty({ type: String, nullable: true })
  postalCode!: string | null;

  @ApiProperty()
  isDefault!: boolean;
}

export function toAddressDto(address: CustomerAddress): AddressDto {
  const { id, label, fullName, phoneE164, area, addressLine1, addressLine2 } = address;
  const { landmark, postalCode, isDefault } = address;
  return {
    id,
    label,
    fullName,
    phoneE164,
    city: toCityDto(address.city!),
    area,
    addressLine1,
    addressLine2,
    landmark,
    postalCode,
    isDefault,
  };
}
