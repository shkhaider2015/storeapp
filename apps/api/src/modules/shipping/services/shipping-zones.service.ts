import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager, In } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { assignDefined, takenField, versionConflict } from '../../../core/http/edit-rules';
import { TransactionService } from '../../../core/state-machine/transaction.service';
import { CitiesService } from '../../geography/cities.service';
import { City } from '../../geography/entities/city.entity';
import { ShippingZone } from '../entities/shipping-zone.entity';

export interface ShippingZoneInput {
  name: string;
  fee: number;
  freeShippingThreshold?: number | null;
  isActive?: boolean;
  /** Every city of the zone; left out = unchanged. */
  cityIds?: string[];
}

export interface ShippingZoneView {
  zone: ShippingZone;
  /** By English name. */
  cities: City[];
}

/** Shipping zones and which cities they hold (`shipping.manage`). */
@Injectable()
export class ShippingZonesService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly cities: CitiesService,
  ) {}

  async list(): Promise<ShippingZoneView[]> {
    const { manager } = this.dataSource;
    return this.views(manager, await manager.find(ShippingZone, { order: { name: 'ASC' } }));
  }

  create({ cityIds = [], ...input }: ShippingZoneInput): Promise<ShippingZoneView> {
    return this.tx.run(async ({ manager }) => {
      const zone = manager.create(ShippingZone, {
        ...input,
        freeShippingThreshold: input.freeShippingThreshold ?? null,
        isActive: input.isActive ?? true,
      });
      await this.assertNameFree(manager, zone);
      await manager.save(zone);
      await this.cities.setZoneCities(manager, zone.id, cityIds);
      return this.view(manager, zone);
    });
  }

  update(
    id: string,
    { version, cityIds, ...changes }: Partial<ShippingZoneInput> & { version: number },
  ): Promise<ShippingZoneView> {
    return this.tx.run(async ({ manager }) => {
      const zone = await this.lock(manager, id, version);
      assignDefined<ShippingZone>(zone, changes);
      await this.assertNameFree(manager, zone);
      await manager.save(zone);
      if (cityIds) await this.cities.setZoneCities(manager, id, cityIds);
      return this.view(manager, zone);
    });
  }

  /** Its cities go back to the default fee. */
  async remove(id: string, version: number): Promise<void> {
    await this.tx.run(async ({ manager }) => {
      const zone = await this.lock(manager, id, version);
      await this.cities.setZoneCities(manager, id, []);
      await manager.remove(zone);
    });
  }

  private async lock(manager: EntityManager, id: string, version: number): Promise<ShippingZone> {
    const zone = await manager.findOne(ShippingZone, {
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
    if (!zone) throw DomainError.notFound('Shipping zone not found');
    if (zone.version !== version) throw versionConflict();
    return zone;
  }

  private async assertNameFree(manager: EntityManager, { id, name }: ShippingZone): Promise<void> {
    const same = await manager.findOneBy(ShippingZone, { name });
    if (same && same.id !== id) throw takenField('name', 'Another zone has this name');
  }

  private async view(manager: EntityManager, zone: ShippingZone): Promise<ShippingZoneView> {
    return (await this.views(manager, [zone]))[0]!;
  }

  private async views(manager: EntityManager, zones: ShippingZone[]): Promise<ShippingZoneView[]> {
    const cities = await manager.find(City, {
      where: { shippingZoneId: In(zones.map((z) => z.id)) },
      order: { nameEn: 'ASC' },
    });
    const byZone = Map.groupBy(cities, (c) => c.shippingZoneId);
    return zones.map((zone) => ({ zone, cities: byZone.get(zone.id) ?? [] }));
  }
}
