import type { DataSource } from 'typeorm';
import { parseEnv } from '../../core/config/env.schema';
import { seedCities } from './cities.seed';
import { seedCouriers } from './couriers.seed';
import { seedMessageTemplates } from './message-templates.seed';
import { seedPermissions, seedSuperAdmin, seedSystemRoles } from './staff.seed';
import { seedStoreSettings } from './store-settings.seed';

/**
 * Base data every deployment needs. Idempotent: safe to run on every deploy; it inserts
 * what is missing and never overwrites edited data. The demo catalogs are
 * separate (`pnpm db:seed:demo`).
 */
export async function runSeeds(dataSource: DataSource): Promise<Record<string, boolean>> {
  const env = parseEnv();
  const newPermissions = await seedPermissions(dataSource);
  return {
    storeSettings: await seedStoreSettings(dataSource),
    permissions: newPermissions.length > 0,
    systemRoles: await seedSystemRoles(dataSource, newPermissions),
    messageTemplates: (await seedMessageTemplates(dataSource)) > 0,
    cities: (await seedCities(dataSource)) > 0,
    couriers: (await seedCouriers(dataSource)) > 0,
    superAdmin: await seedSuperAdmin(dataSource, {
      email: env.SEED_SUPERADMIN_EMAIL,
      fullName: env.SEED_SUPERADMIN_NAME,
      password: env.SEED_SUPERADMIN_PASSWORD,
    }),
  };
}
