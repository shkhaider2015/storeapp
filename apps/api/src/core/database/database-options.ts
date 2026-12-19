import type { DataSourceOptions } from 'typeorm';
import { type Env } from '../config/env.schema';

/**
 * Shared Postgres options. Schema changes only through migrations (CLAUDE.md rule 1):
 * `synchronize` stays false everywhere and is not configurable.
 */
export type DatabaseEnv = Pick<
  Env,
  'DB_HOST' | 'DB_PORT' | 'DB_NAME' | 'DB_USER' | 'DB_PASSWORD' | 'DB_POOL_SIZE'
>;

export function baseDatabaseOptions(env: DatabaseEnv, applicationName: string): DataSourceOptions {
  return {
    type: 'postgres',
    host: env.DB_HOST,
    port: env.DB_PORT,
    database: env.DB_NAME,
    username: env.DB_USER,
    password: env.DB_PASSWORD,
    synchronize: false,
    migrationsRun: false,
    logging: false,
    applicationName,
    poolSize: env.DB_POOL_SIZE,
    // Sessions run in UTC; business time zone logic lives in packages/shared (rule 4).
    extra: { options: '-c timezone=UTC' },
  };
}
