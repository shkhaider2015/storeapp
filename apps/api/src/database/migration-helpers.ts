import type { QueryRunner } from 'typeorm';

/**
 * The runtime role (DB_USER), quoted for SQL. Migrations use it to revoke
 * privileges on append-only tables.
 */
export function appRole(queryRunner: QueryRunner): string {
  const role = process.env.DB_USER;
  if (!role) throw new Error('DB_USER must be set when running migrations.');
  return queryRunner.connection.driver.escape(role);
}
