import { Inject, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  type CourierCapabilities,
  type CourierCode,
  ErrorCode,
  Serviceability,
  serviceability,
} from '@storeapp/shared';
import { DataSource, type EntityManager, In } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { CourierCityCoverage } from '../entities/courier-city-coverage.entity';
import { Courier } from '../entities/courier.entity';
import {
  COURIER_PROVIDERS,
  type CourierProvider,
  type CourierProviders,
  NO_CAPABILITIES,
} from '../providers/courier-provider.interface';

export interface CourierView {
  courier: Courier;
  /** Switched on, and its provider has credentials. */
  available: boolean;
  configured: boolean;
  capabilities: CourierCapabilities;
}

export interface CourierOption extends CourierView {
  serviceability: Serviceability;
  coverage: CourierCityCoverage | null;
}

/** Couriers, and which of them can take an order where (docs/11-workflows.md §4). */
@Injectable()
export class CouriersService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Inject(COURIER_PROVIDERS) private readonly providers: CourierProviders,
  ) {}

  /** In the order staff see them. */
  async list(manager: EntityManager = this.dataSource.manager): Promise<CourierView[]> {
    const couriers = await manager.find(Courier, { order: { sortOrder: 'ASC', name: 'ASC' } });
    return couriers.map((courier) => this.view(courier));
  }

  async get(id: string, manager: EntityManager = this.dataSource.manager): Promise<CourierView> {
    const courier = await manager.findOneBy(Courier, { id });
    if (!courier) throw DomainError.notFound('Courier not found');
    return this.view(courier);
  }

  provider(code: CourierCode): CourierProvider | null {
    return this.providers.get(code) ?? null;
  }

  /** Every courier, with whether it can take an order to the city. */
  async options(
    cityId: string,
    cod: boolean,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<CourierOption[]> {
    const couriers = await this.list(manager);
    const coverage = couriers.length
      ? await manager.findBy(CourierCityCoverage, {
          cityId,
          courierId: In(couriers.map((view) => view.courier.id)),
        })
      : [];
    const byCourier = new Map(coverage.map((row) => [row.courierId, row]));
    return couriers.map((view) => {
      const row = byCourier.get(view.courier.id) ?? null;
      return {
        ...view,
        coverage: row,
        serviceability: serviceability(row, { cod, available: view.available }),
      };
    });
  }

  /** 409 unless the courier can take an order to the city; the API rejects, not only the UI. */
  async assertServiceable(
    courierId: string,
    cityId: string,
    cod: boolean,
    manager: EntityManager = this.dataSource.manager,
  ): Promise<Courier> {
    const option = (await this.options(cityId, cod, manager)).find(
      (candidate) => candidate.courier.id === courierId,
    );
    if (!option) throw DomainError.invalidField('courierId', 'isValid', 'No such courier');
    if (option.serviceability === Serviceability.SERVED) return option.courier;
    const details = [{ field: 'courierId', serviceability: option.serviceability }];
    if (option.serviceability === Serviceability.UNAVAILABLE) {
      throw DomainError.conflict(
        ErrorCode.COURIER_UNAVAILABLE,
        'This courier is switched off or not configured',
        details,
      );
    }
    throw DomainError.conflict(
      ErrorCode.COURIER_NOT_SERVICEABLE,
      'This courier does not deliver this order to its city',
      details,
    );
  }

  private view(courier: Courier): CourierView {
    const provider = this.provider(courier.code);
    const configured = provider?.configured ?? false;
    return {
      courier,
      configured,
      available: courier.isActive && configured,
      capabilities: provider?.capabilities ?? NO_CAPABILITIES,
    };
  }
}
