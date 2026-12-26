import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { ErrorCode, type Province } from '@storeapp/shared';
import { DataSource, type EntityManager, In, QueryFailedError } from 'typeorm';
import { likeTerm } from '../../core/database/like';
import { DomainError } from '../../core/http/domain-error';
import { assignDefined, takenField, versionConflict } from '../../core/http/edit-rules';
import { Paginated } from '../../core/http/paginated';
import { TransactionService } from '../../core/state-machine/transaction.service';
import { ShippingZone } from '../shipping/entities/shipping-zone.entity';
import { NO_ZONE } from './city.dto';
import { City } from './entities/city.entity';

export interface CityListQuery {
  page: number;
  pageSize: number;
  search?: string;
  province?: Province;
  /** A zone id or NO_ZONE. */
  zoneId?: string;
}

export interface CityInput {
  nameEn: string;
  nameUr: string;
  province: Province;
  shippingZoneId?: string | null;
  isActive?: boolean;
  aliases?: string[];
}

const FOREIGN_KEY_VIOLATION = '23503';

@Injectable()
export class CitiesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
  ) {}

  /** Cities customers can choose, in English alphabetical order. */
  listActive(): Promise<City[]> {
    return this.dataSource.manager.find(City, {
      where: { isActive: true },
      order: { nameEn: 'ASC' },
    });
  }

  async assertActive(id: string): Promise<void> {
    if (await this.dataSource.manager.existsBy(City, { id, isActive: true })) return;
    throw DomainError.invalidField('cityId', 'isIn', 'We do not deliver to this city');
  }

  async list(query: CityListQuery): Promise<Paginated<City>> {
    const { page, pageSize, search, province, zoneId } = query;
    const cities = this.dataSource.manager
      .createQueryBuilder(City, 'city')
      .leftJoinAndSelect('city.shippingZone', 'zone')
      .orderBy('city.nameEn', 'ASC')
      .addOrderBy('city.id', 'ASC')
      .skip((page - 1) * pageSize)
      .take(pageSize);
    if (search) {
      cities.andWhere(
        `(city.name_en ILIKE :term OR city.name_ur ILIKE :term
          OR EXISTS (SELECT 1 FROM unnest(city.aliases) alias WHERE alias ILIKE :term))`,
        { term: likeTerm(search) },
      );
    }
    if (province) cities.andWhere('city.province = :province', { province });
    if (zoneId === NO_ZONE) cities.andWhere('city.shipping_zone_id IS NULL');
    else if (zoneId) cities.andWhere('city.shipping_zone_id = :zoneId', { zoneId });
    const [items, total] = await cities.getManyAndCount();
    return new Paginated(items, { page, pageSize, total });
  }

  create(input: CityInput): Promise<City> {
    return this.tx.run(async ({ manager }) => {
      const city = manager.create(City, {
        ...input,
        shippingZoneId: input.shippingZoneId ?? null,
        isActive: input.isActive ?? true,
        aliases: input.aliases ?? [],
      });
      await this.assertValid(manager, city);
      await manager.save(city);
      return this.view(manager, city.id);
    });
  }

  update(
    id: string,
    { version, ...changes }: Partial<CityInput> & { version: number },
  ): Promise<City> {
    return this.tx.run(async ({ manager }) => {
      const city = await this.lock(manager, id, version);
      assignDefined<City>(city, changes);
      await this.assertValid(manager, city);
      await manager.save(city);
      return this.view(manager, id);
    });
  }

  /** Only a city no address uses; others are deactivated. */
  async remove(id: string, version: number): Promise<void> {
    try {
      await this.tx.run(async ({ manager }) => {
        await manager.remove(await this.lock(manager, id, version));
      });
    } catch (err) {
      const { code } = (err instanceof QueryFailedError ? err.driverError : {}) as {
        code?: string;
      };
      if (code !== FOREIGN_KEY_VIOLATION) throw err;
      throw DomainError.conflict(
        ErrorCode.CITY_IN_USE,
        'Some addresses are in this city. Deactivate it instead.',
      );
    }
  }

  /** Makes these the only cities of the zone. Cities of other zones move over. */
  async setZoneCities(
    manager: EntityManager,
    zoneId: string,
    cityIds: readonly string[],
  ): Promise<void> {
    const wanted = new Set(cityIds);
    const cities = await manager.find(City, {
      where: [{ shippingZoneId: zoneId }, { id: In([...wanted]) }],
      order: { id: 'ASC' },
      lock: { mode: 'pessimistic_write' },
    });
    if (cities.filter((c) => wanted.has(c.id)).length !== wanted.size) {
      throw DomainError.invalidField('cityIds', 'isIn', 'Some of these cities do not exist');
    }
    for (const city of cities) {
      const next = wanted.has(city.id) ? zoneId : null;
      if (city.shippingZoneId === next) continue;
      // One save each: the audit log records every city that changes its fee.
      await manager.save(Object.assign(city, { shippingZoneId: next }));
    }
  }

  private async lock(manager: EntityManager, id: string, version: number): Promise<City> {
    const city = await manager.findOne(City, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!city) throw DomainError.notFound('City not found');
    if (city.version !== version) throw versionConflict();
    return city;
  }

  private view(manager: EntityManager, id: string): Promise<City> {
    return manager.findOneOrFail(City, { where: { id }, relations: { shippingZone: true } });
  }

  private async assertValid(manager: EntityManager, city: City): Promise<void> {
    const { id, province, nameEn, shippingZoneId } = city;
    const same = await manager.findOneBy(City, { province, nameEn });
    if (same && same.id !== id) {
      throw takenField('nameEn', 'This province already has a city with that name');
    }
    if (shippingZoneId && !(await manager.existsBy(ShippingZone, { id: shippingZoneId }))) {
      throw DomainError.invalidField('shippingZoneId', 'isIn', 'This zone does not exist');
    }
  }
}
