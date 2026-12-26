import type { INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ImagePurpose, SystemRole } from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { DEMO_CATEGORIES, DEMO_PRODUCTS } from '../src/database/seeds/demo/demo-catalog';
import { DEMO_ZONES } from '../src/database/seeds/demo/demo-offers';
import { DemoSeedModule } from '../src/database/seeds/demo/demo-seed.module';
import { seedDemoCatalog } from '../src/database/seeds/demo/seed-demo-catalog';
import { InventoryLedgerService } from '../src/modules/inventory/services/inventory-ledger.service';
import { createStaff } from './support/staff';

describe('Demo catalogs (e2e)', () => {
  let app: INestApplicationContext;
  let db: DataSource;

  beforeAll(async () => {
    // The module of `pnpm db:seed:demo` itself: the api would hide what it fails to import.
    app = await NestFactory.createApplicationContext(DemoSeedModule, { logger: ['error'] });
    db = app.get(DataSource);
    await createStaff(db, { roles: [SystemRole.SUPER_ADMIN] });
  });
  afterAll(async () => {
    // Other suites price deliveries at the default fee: the demo zones must not outlive this one.
    const names = DEMO_ZONES.map((zone) => zone.name);
    await db.query(
      `UPDATE cities SET shipping_zone_id = NULL
        WHERE shipping_zone_id IN (SELECT id FROM shipping_zones WHERE name = ANY($1))`,
      [names],
    );
    await db.query(`DELETE FROM shipping_zones WHERE name = ANY($1)`, [names]);
    await app.close();
  });

  it('seeds clothing and perfume, published and complete, and only once', async () => {
    expect(await seedDemoCatalog(app)).toEqual({
      attributes: true,
      categories: true,
      products: true,
      pictures: true,
      zones: true,
      coupons: true,
    });
    const counts = async () => {
      const [row] = (await db.query(
        `SELECT count(*)::int AS products,
                (SELECT count(*)::int FROM product_variants) AS variants,
                (SELECT count(*)::int FROM inventory_movements) AS movements,
                (SELECT count(*)::int FROM images WHERE purpose = $1) AS images
           FROM products`,
        [ImagePurpose.CATALOG],
      )) as Record<string, number>[];
      return row!;
    };
    const before = await counts();
    expect(await seedDemoCatalog(app)).toEqual({
      attributes: false,
      categories: false,
      products: false,
      pictures: false,
      zones: false,
      coupons: false,
    });
    expect(await counts()).toEqual(before);

    for (const root of DEMO_CATEGORIES.filter((c) => c.parent === null)) {
      const leaves = DEMO_CATEGORIES.filter((c) => c.parent === root.slug).map((c) => c.slug);
      const slugs = DEMO_PRODUCTS.filter((p) => leaves.includes(p.category)).map((p) => p.slug);
      const rows = (await db.query(
        `SELECT p.slug FROM products p JOIN categories c ON c.id = p.primary_category_id
          WHERE c.slug = ANY($1) AND p.status = 'PUBLISHED' AND p.urdu_complete
            AND p.min_price > 0
            AND EXISTS (SELECT 1 FROM product_images i WHERE i.product_id = p.id)`,
        [leaves],
      )) as { slug: string }[];
      expect(slugs.length).toBeGreaterThan(0);
      expect(rows.map((r) => r.slug).sort()).toEqual([...slugs].sort());
    }
    expect(await app.get(InventoryLedgerService).findMismatches()).toEqual([]);
  });

  it('shows each colour its own picture', async () => {
    const rows = (await db.query(
      `SELECT count(DISTINCT vi.image_id)::int AS images, count(*)::int AS variants
         FROM product_variants v JOIN products p ON p.id = v.product_id
         JOIN variant_images vi ON vi.variant_id = v.id
        WHERE p.slug = 'classic-linen-kurta'`,
    )) as { images: number; variants: number }[];
    expect(rows).toEqual([{ images: 3, variants: 12 }]);
  });
});
