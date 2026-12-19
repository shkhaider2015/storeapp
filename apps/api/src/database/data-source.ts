import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { parseEnv } from '../core/config/env.schema';
import { baseDatabaseOptions } from '../core/database/database-options';

/**
 * Data source for the TypeORM CLI (migrations). Connects as the schema owner
 * (DB_MIGRATION_USER); the running app uses the DML-only role (DB_USER).
 * Used from the compiled output: dist/database/data-source.js.
 */
const env = parseEnv();
if (!env.DB_MIGRATION_USER || !env.DB_MIGRATION_PASSWORD) {
  throw new Error('DB_MIGRATION_USER and DB_MIGRATION_PASSWORD are required to run migrations.');
}

export default new DataSource({
  ...baseDatabaseOptions(
    { ...env, DB_USER: env.DB_MIGRATION_USER, DB_PASSWORD: env.DB_MIGRATION_PASSWORD },
    'storeapp-migrations',
  ),
  entities: [join(__dirname, '..', '**', '*.entity.js')],
  migrations: [join(__dirname, 'migrations', '*.js')],
  migrationsTransactionMode: 'each',
});
