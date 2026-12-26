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
  // Orders, catalog, carts, coupons, couriers, customers, messages, staff, roles and link tokens start fresh each run; the seed recreates the defaults.
  // The stock ledger refuses DELETE; only the schema owner can lift that, and only here.
  await dataSource.query(`
    ALTER TABLE inventory_movements DISABLE TRIGGER trg_inventory_movements_append_only;
    DELETE FROM inventory_movements;
    ALTER TABLE inventory_movements ENABLE TRIGGER trg_inventory_movements_append_only;
    ALTER TABLE payment_transactions DISABLE TRIGGER trg_payment_transactions_append_only;
    DELETE FROM payment_transactions;
    ALTER TABLE payment_transactions ENABLE TRIGGER trg_payment_transactions_append_only;
    DELETE FROM payments;
    ALTER TABLE order_edits DISABLE TRIGGER trg_order_edits_append_only;
    DELETE FROM order_edits;
    ALTER TABLE order_edits ENABLE TRIGGER trg_order_edits_append_only;
    ALTER TABLE order_notes DISABLE TRIGGER trg_order_notes_append_only;
    DELETE FROM order_notes;
    ALTER TABLE order_notes ENABLE TRIGGER trg_order_notes_append_only;
    DELETE FROM fulfillment_issues;
    DELETE FROM fulfillment_task_items;
    DELETE FROM fulfillment_tasks;
    DELETE FROM shipment_packages;
    DELETE FROM shipments;
    DELETE FROM message_logs;
    DELETE FROM carts;
    DELETE FROM coupon_redemptions;
    DELETE FROM order_discounts;
    DELETE FROM order_items;
    DELETE FROM orders;
    DELETE FROM order_number_counters;
    DELETE FROM phone_risk_profiles;
    DELETE FROM coupon_categories;
    DELETE FROM coupon_products;
    DELETE FROM coupons;
    DELETE FROM variant_images;
    DELETE FROM product_images;
    DELETE FROM variant_attribute_values;
    DELETE FROM product_variants;
    DELETE FROM product_specifications;
    DELETE FROM product_variant_axes;
    DELETE FROM product_categories;
    DELETE FROM products;
    DELETE FROM category_attributes;
    DELETE FROM attribute_values;
    DELETE FROM attributes;
    DELETE FROM categories;
    UPDATE store_settings SET logo_image_id = NULL, logo_dark_image_id = NULL, favicon_image_id = NULL;
    DELETE FROM images;
    DELETE FROM message_templates;
    DELETE FROM webhook_events;
    DELETE FROM customer_addresses;
    DELETE FROM customers;
    DELETE FROM courier_city_coverage;
    DELETE FROM couriers;
    DELETE FROM cities;
    DELETE FROM shipping_zones;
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
