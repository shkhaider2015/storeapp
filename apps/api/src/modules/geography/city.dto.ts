import { ApiProperty } from '@nestjs/swagger';
import { Province } from '@storeapp/shared';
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
