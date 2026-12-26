import { CourierCode } from '@storeapp/shared';
import type { DataSource } from 'typeorm';
import { Courier } from '../../modules/couriers/entities/courier.entity';

/**
 * The couriers the app has a provider for (docs/02-data-model.md §17). Only the mock courier
 * starts switched on; it is offered where its provider is enabled (MOCK_COURIER, never in
 * production). PostEx and TCS wait for their APIs (phases L2, L3).
 */
const DEFAULT_COURIERS: readonly Pick<Courier, 'code' | 'name' | 'isActive' | 'sortOrder'>[] = [
  { code: CourierCode.MOCK, name: 'Mock courier', isActive: true, sortOrder: 0 },
  { code: CourierCode.POSTEX, name: 'PostEx', isActive: false, sortOrder: 1 },
  { code: CourierCode.TCS, name: 'TCS', isActive: false, sortOrder: 2 },
];

/** Adds couriers that are missing; never changes one staff edited. Returns how many it added. */
export async function seedCouriers(dataSource: DataSource): Promise<number> {
  const rows = DEFAULT_COURIERS.map((courier) => {
    const row = dataSource.manager.create(Courier, { ...courier, version: 1 });
    row.assignId();
    return row;
  });
  const result = await dataSource
    .createQueryBuilder()
    .insert()
    .into(Courier)
    .values(rows)
    .orIgnore()
    .execute();
  return (result.raw as unknown[]).length;
}
