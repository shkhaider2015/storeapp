import type { DataSource } from 'typeorm';
import { seedStoreSettings } from './store-settings.seed';

/**
 * Base data every deployment needs. Idempotent: safe to run on every deploy.
 * Roles, permissions and the SUPER_ADMIN arrive in Phase 3; demo catalog later.
 */
export async function runSeeds(dataSource: DataSource): Promise<Record<string, boolean>> {
  return {
    storeSettings: await seedStoreSettings(dataSource),
  };
}
