import type { INestApplicationContext } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Coupon } from '../../../modules/coupons/entities/coupon.entity';
import { CouponsService } from '../../../modules/coupons/services/coupons.service';
import { City } from '../../../modules/geography/entities/city.entity';
import { ShippingZone } from '../../../modules/shipping/entities/shipping-zone.entity';
import { ShippingZonesService } from '../../../modules/shipping/services/shipping-zones.service';
import { DEMO_COUPONS, DEMO_ZONES } from './demo-offers';

/** Adds the zones that are missing, by name. A city that has a zone keeps it. */
export async function seedZones(app: INestApplicationContext): Promise<boolean> {
  const { manager } = app.get(DataSource);
  let added = false;
  for (const { name, fee, cities } of DEMO_ZONES) {
    if (await manager.existsBy(ShippingZone, { name })) continue;
    const found = await manager.find(City, {
      where: cities.map(([province, nameEn]) => ({ province, nameEn })),
    });
    const cityIds = found.filter((c) => !c.shippingZoneId).map((c) => c.id);
    await app.get(ShippingZonesService).create({ name, fee, cityIds });
    added = true;
  }
  return added;
}

/** Adds the coupons that are missing, deleted ones included. */
export async function seedCoupons(
  app: INestApplicationContext,
  categories: Map<string, string>,
  actorId: string,
): Promise<boolean> {
  const { manager } = app.get(DataSource);
  let added = false;
  for (const { categories: slugs, ...coupon } of DEMO_COUPONS) {
    if (await manager.exists(Coupon, { where: { code: coupon.code }, withDeleted: true })) continue;
    const categoryIds = slugs?.map((slug) => categories.get(slug)!);
    await app.get(CouponsService).create({ ...coupon, categoryIds }, actorId);
    added = true;
  }
  return added;
}
