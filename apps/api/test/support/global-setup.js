/* Runs once before the e2e suites: migrate the test database and reset test Redis. */
const { applyTestEnv } = require('./test-env');

module.exports = async function globalSetup() {
  applyTestEnv();
  if (!/_test$/.test(process.env.DB_NAME)) {
    throw new Error(
      `Refusing to run e2e tests against "${process.env.DB_NAME}" (name must end in _test).`,
    );
  }

  // Compiled by `nest build` (see the test:e2e script); connects as the schema owner.
  const dataSource = require('../../dist/database/data-source.js').default;
  await dataSource.initialize();
  await dataSource.runMigrations();
  // Catalog, staff, roles and link tokens start fresh each run; the seed recreates the defaults.
  await dataSource.query(`
    DELETE FROM category_attributes;
    DELETE FROM attribute_values;
    DELETE FROM attributes;
    DELETE FROM categories;
    UPDATE store_settings SET logo_image_id = NULL, logo_dark_image_id = NULL, favicon_image_id = NULL;
    DELETE FROM images;
    DELETE FROM staff_user_roles;
    DELETE FROM role_permissions;
    DELETE FROM roles;
    DELETE FROM auth_tokens;
    UPDATE store_settings SET updated_by = NULL;
    DELETE FROM staff_users;`);
  await require('../../dist/database/seeds/run-seeds.js').runSeeds(dataSource);
  // Fixture table for state machine tests (not part of the app schema).
  await dataSource.query(`
    CREATE TABLE IF NOT EXISTS e2e_machine_records (
      id uuid PRIMARY KEY,
      status text NOT NULL,
      version int NOT NULL DEFAULT 1
    )`);
  await dataSource.destroy();

  const Redis = require('ioredis');
  const redis = new Redis(process.env.REDIS_URL);
  await redis.flushdb();
  await redis.quit();
};
