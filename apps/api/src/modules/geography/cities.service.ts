import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DomainError } from '../../core/http/domain-error';
import { City } from './entities/city.entity';

@Injectable()
export class CitiesService {
  constructor(@InjectRepository(City) private readonly cities: Repository<City>) {}

  /** Cities customers can choose, in English alphabetical order. */
  listActive(): Promise<City[]> {
    return this.cities.find({ where: { isActive: true }, order: { nameEn: 'ASC' } });
  }

  async assertActive(id: string): Promise<void> {
    if (await this.cities.existsBy({ id, isActive: true })) return;
    throw DomainError.invalidField('cityId', 'isIn', 'We do not deliver to this city');
  }
}
