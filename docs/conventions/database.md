# Database conventions

Design background: [02-data-model.md](../02-data-model.md),
[01-architecture.md §9](../01-architecture.md#9-timezone-rules).

## Migrations

- TypeORM migrations only; `synchronize: false` in every environment.
- Generate, then read and tidy the migration by hand: name constraints and indexes,
  remove noise, add `CHECK` constraints and triggers TypeORM doesn't generate.
- Never edit a merged migration. Fix forward with a new one.
- Every migration must apply to an empty database and to the previous release's schema
  (CI checks both). Write a working `down()` where possible.
- Migrations run as `app_owner`; the application runs as `app_rw`. Grant `app_rw` only
  what it needs; append-only tables get `INSERT, SELECT` only.

## Tables and columns

| Topic | Rule |
|---|---|
| Names | `snake_case`, plural table names, `snake_case` columns; entities in PascalCase singular |
| Primary keys | `uuid` v7 for business entities; `bigint generated always as identity` for high-volume append-only tables (movements, history, logs, audit) |
| Timestamps | `created_at`, `updated_at` as `timestamptz` (UTC) |
| Money | `bigint` minor units (paisa). Never `float`, `real` or `double` |
| Bilingual text | Paired `xxx_en` (NOT NULL) and `xxx_ur` (nullable while draft) |
| Enums | `text` + `CHECK` built from the enum in `packages/shared`, not native Postgres enums |
| Optimistic locking | `version int` on orders, products, product_variants, coupons, shipping_zones, cities, store_settings |
| Soft delete | `deleted_at` on catalog entities, coupons, content. Financial records are never deleted |
| Actors | `created_by` / `updated_by` reference `staff_users.id` where staff create rows |
| Tenancy | **No tenant or store ID columns, ever** |
| Phones | Stored in E.164 (`+92…`) |

## Indexes

- Index every foreign key and every column used in list filters or sort orders.
- Use partial indexes for queue-style queries (e.g. `WHERE status = 'PENDING_PAYMENT'`).
- Full-text search uses generated `tsvector` columns with GIN indexes (`english` for EN,
  `simple` + `pg_trgm` for UR after Urdu normalization).
- `audit_logs` is partitioned by month (UTC). The worker's daily `maintenance` job calls
  `ensure_audit_log_partitions()` (owner rights, SECURITY DEFINER) to keep 3 months ready;
  rows without a partition land in `audit_logs_default`. Its entity is
  `synchronize: false`, so schema changes to it are hand-written migrations.

## Append-only tables

`audit_logs`, `inventory_movements`, `status_history`, `payment_transactions` and other
log tables are append-only: the app role has no UPDATE/DELETE, and a trigger rejects
changes. Corrections are new rows, never edits.

## Stock

- `product_variants.stock` must always equal the sum of its `inventory_movements`.
- Decrement with a conditional update (`… SET stock = stock - :qty WHERE id = :id AND
  stock >= :qty`) and treat 0 affected rows as out-of-stock. Insert the movement in the
  same transaction.
- A nightly job checks the ledger and alerts on drift.

## Time

- The DB session and Node process run in UTC.
- Business-day grouping: `date_trunc('day', created_at AT TIME ZONE 'Asia/Karachi')`.
- Never use a fixed `+05:00` offset; always the IANA zone.

## Seeds

- Seeds are idempotent (safe to re-run) and live in `src/database/seeds/`.
- Required seeds: SUPER_ADMIN, permissions and default roles, cities,
  couriers, store settings with the default theme, and clothing **and** perfume demo
  catalogs in English and Urdu.
- The demo catalogs, with their zones and coupons, run separately (`pnpm db:seed:demo`, `src/database/seeds/demo/`),
  through the real services in `DemoSeedModule`. A module those services need must be
  imported there too; `demo-seed.e2e-spec.ts` boots that module.
- Seed credentials come from env vars, never hard-coded.
- Seeds insert what is missing and never overwrite edited rows (`INSERT … ON CONFLICT DO
  NOTHING`); `runSeeds()` in `src/database/seeds/run-seeds.ts` lists them in order and
  the e2e global setup runs them on the test database.

## Queries

- Use the repository/query builder with parameters; never interpolate user input into
  SQL.
- Avoid N+1: load relations explicitly or use joins for list endpoints.
- Report queries run against business-day ranges from the shared date helpers.
