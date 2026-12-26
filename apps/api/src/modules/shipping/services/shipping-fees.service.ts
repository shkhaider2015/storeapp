import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { City } from '../../geography/entities/city.entity';
import { SettingsService } from '../../settings/settings.service';
import { ShippingZone } from '../entities/shipping-zone.entity';

/** What delivery to one city costs. Money values are paisa. */
export interface ShippingRate {
  fee: number;
  /** Orders from this amount ship free; null = never. */
  freeThreshold: number | null;
}

/** Delivery fees from the zones and the store settings (docs/11-workflows.md §11). */
@Injectable()
export class ShippingFeesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly settings: SettingsService,
  ) {}

  async rateFor(
    cityId: string,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<ShippingRate> {
    const settings = await this.settings.get();
    const city = await manager.findOne(City, {
      where: { id: cityId, isActive: true },
      relations: { shippingZone: true },
    });
    if (!city) {
      throw DomainError.invalidField('cityId', 'isIn', 'We do not deliver to this city');
    }
    const zone = city.shippingZone?.isActive ? city.shippingZone : null;
    return {
      fee: zone?.fee ?? settings.defaultShippingFee,
      freeThreshold: zone?.freeShippingThreshold ?? settings.freeShippingThreshold,
    };
  }

  /**
   * The amount for free delivery that holds in every city, to show before the city is
   * known. Null when there is none, or when a zone has its own.
   */
  async commonFreeThreshold(): Promise<number | null> {
    const { freeShippingThreshold } = await this.settings.get();
    if (freeShippingThreshold === null) return null;
    const different = await this.dataSource.manager
      .createQueryBuilder(ShippingZone, 'zone')
      .where('zone.is_active AND zone.free_shipping_threshold <> :threshold', {
        threshold: freeShippingThreshold,
      })
      .getExists();
    return different ? null : freeShippingThreshold;
  }
}
