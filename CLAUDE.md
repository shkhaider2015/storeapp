# Storeapp

A reusable **single-store** e-commerce platform: one deployment = one brand. It sells any
product type configured from the admin panel (clothing, perfume, …), takes ONLINE and
Cash-on-Delivery payments, runs in English and Urdu (RTL), and has a warehouse
fulfillment workflow, courier integrations and full returns.

The design is approved (2026-12-19). The detailed design lives in [docs/](docs/README.md);
the phase being built is tracked in [docs/08-implementation-plan.md](docs/08-implementation-plan.md).
Read the relevant design doc before building a feature, and update it in the same change
when the design changes.

## Tech stack

- **API**: NestJS, TypeORM, PostgreSQL 16, Redis 7, BullMQ. One codebase, two processes:
  `api` (HTTP, webhooks, Swagger) and `worker` (queues and scheduled jobs).
- **Web**: Next.js App Router (SSR/ISR), Redux Toolkit + RTK Query, Formik + Yup,
  Ant Design, SCSS modules, `next-intl`. Storefront and admin are one app.
- **Monorepo**: pnpm workspaces + Turborepo.
- **Quality**: Swagger/OpenAPI for every endpoint, Storybook for every reusable
  component, Jest unit tests, supertest API e2e, Playwright e2e, Sentry on api and web.
- **Dev services** (Docker Compose): Postgres, Redis, SeaweedFS (S3-compatible storage), Mailpit (email, and
  text messages in development).

## Folder structure

```
apps/api/         NestJS: src/core (cross-cutting), src/modules/<domain>, src/database (migrations, seeds)
apps/web/         Next.js: app/[locale]/(store) = clay storefront, app/[locale]/admin = plain AntD admin
packages/shared/  Framework-free: enums, state-machine tables, permission codes, limits, regexes,
                  error codes, money/phone/date helpers, theme types. No NestJS/React/TypeORM imports.
packages/api-client/  Generated OpenAPI types. Never edit by hand; regenerate.
packages/config/  ESLint, Prettier, stylelint, tsconfig bases
docker/           docker-compose.yml + Postgres init (roles app_owner, app_rw)
e2e/              Playwright suites
docs/             Design docs; docs/conventions/ holds the detailed coding guidance
```

Full tree: [docs/06-folder-structure.md](docs/06-folder-structure.md).

## Non-negotiable rules

These hold everywhere, in every phase. If a task seems to need breaking one, stop and ask.

**Data and database**
1. Schema changes only through TypeORM migrations. `synchronize` is always `false`. Never
   edit a migration after it is merged; write a new one.
2. Single store: **no tenant or store IDs** on any table. Store configuration lives in the
   one `store_settings` row; rebranding is settings + seed data, never code.
3. Money is integer minor units (`bigint`, paisa), never floating point. Use the money
   helpers in `packages/shared`.
4. Timestamps are `timestamptz` stored in UTC. All business logic ("today", reports, SLA
   timers, coupon validity, cron jobs) and all display use **Asia/Karachi** via the shared
   date helpers, never raw `new Date()` arithmetic.
5. Stock is changed only through `InventoryService`: a conditional update that cannot go
   below zero plus an `inventory_movements` row, in the same transaction. PostgreSQL is
   the source of truth; Redis only holds reservation expiries.
6. Status columns change only through `StateMachineService.transition()` using the
   transition tables in `packages/shared`. Never set a status column directly.
7. Orders, payments, refunds and other financial records are never deleted.

**Security and trust**
8. Never trust prices, discounts, shipping fees or totals from the client. The server
   recalculates everything on quote, on order placement and on every order edit.
9. Card data never touches our servers (hosted page or gateway-hosted fields only).
10. All credentials (payment, couriers, Twilio, email, storage, Sentry) live only in
    environment variables, validated at boot. Never commit secrets or put them in settings.
11. The API enforces permissions on every admin endpoint (`@RequirePermissions(...)`) and
    ownership on every customer endpoint. Hiding UI is never the only control.
12. Only SUPER_ADMIN manages staff, roles, store settings, templates, analytics IDs and
    audit logs. SUPER_ADMIN-only permissions can never be granted to another role.
13. The same user can never pick and verify the same order (separation of duties).
14. Deactivating staff or changing their roles revokes their refresh tokens and bumps
    `perms_version`, so access ends immediately.
15. Audit logs are **append-only**: no update or delete in app code, enforced in the DB
    (`app_rw` has only INSERT/SELECT; trigger blocks changes). Auditing is captured
    centrally (subscriber + `@Audit()` interceptor), not by hand.
16. Redact passwords, tokens, OTPs, secrets and card-like data in audit logs, gateway and
    courier logs, message logs, app logs and Sentry. Mask PII (phone, email, address)
    wherever it isn't strictly needed; the public tracking page shows masked data only.
17. Webhooks verify signatures and are idempotent by provider event ID. Checkout order
    creation requires an `Idempotency-Key`.

**Integrations**
18. Every external system (payment, couriers, SMS/WhatsApp, email, storage) sits behind
    its provider interface with a mock implementation. Business logic never imports a
    concrete provider. Do not invent endpoint details for Rapid Gateway, PostEx or TCS.

**UI, theme and language**
19. No hard-coded colours, fonts, radii or shadows: use Ant Design tokens or
    `var(--sa-*)` CSS variables via the SCSS partials. No hex values in SCSS or TSX.
20. No hard-coded UI strings: every string comes from `en.json` and `ur.json`, and both
    files always have the same keys. Customer messages (SMS, WhatsApp, email, PDF) come
    from bilingual templates.
21. Use logical CSS properties (`margin-inline-start`, `padding-inline`, …) only, so RTL
    works without duplicate styles. Western digits (0–9) in both languages.
22. Claymorphism is for customer-facing screens only. Admin and staff screens use plain
    Ant Design; never import `components/clay` into `app/[locale]/admin`.
23. Catalog content is bilingual. Products, categories and attributes cannot be
    published until required Urdu fields are filled, and the API enforces it.
24. No analytics scripts on admin pages.

**Shared contracts**
25. Validation limits, regexes, enums, error codes and permission codes come from
    `packages/shared`, used by both class-validator DTOs and Yup schemas. Never duplicate
    them in an app.
26. Every endpoint is documented in Swagger (DTOs, auth, error responses) and returns the
    standard envelope: `{ data, meta? }` or `{ error: { code, message, details, requestId } }`.

## Detailed conventions

Read the matching file before working in that area:

- [docs/conventions/backend.md](docs/conventions/backend.md): read before writing NestJS modules, controllers, services, guards, queues or jobs.
- [docs/conventions/database.md](docs/conventions/database.md): read before adding or changing an entity, migration, seed or query.
- [docs/conventions/frontend.md](docs/conventions/frontend.md): read before writing Next.js pages, components, Redux/RTK Query code or forms.
- [docs/conventions/i18n-and-theming.md](docs/conventions/i18n-and-theming.md): read before touching styles, theme tokens, clay components, translations or RTL.
- [docs/conventions/integrations.md](docs/conventions/integrations.md): read before working on payment, courier, messaging, email, storage or analytics code.
- [docs/conventions/testing.md](docs/conventions/testing.md): read before writing tests or when deciding what a phase must test.

## Commands

Node 24.15+ and pnpm (via `corepack enable pnpm`). Run from the repo root:

- `cp .env.example .env`, `cp apps/api/.env.example apps/api/.env` and
  `cp apps/web/.env.example apps/web/.env.local` (same `INTERNAL_API_SECRET` in both), then
  `pnpm services:up` / `pnpm services:down`: Postgres, Redis, SeaweedFS (S3), Mailpit.
  Change ports in both `.env` files if they clash with local services.
- `pnpm install`, `pnpm db:migrate`, `pnpm db:seed`, then `pnpm dev`: web http://localhost:3000, API
  http://localhost:3001/api/v1 (Swagger at /api/docs), worker http://localhost:3002
  (Bull Board at /queues in development).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`, `pnpm format`.
- One package only: `pnpm --filter @storeapp/api test` (or `@storeapp/web`, `@storeapp/shared`).
- Browser e2e (Playwright, test DB): `pnpm build`, then `pnpm test:browser`. Where
  Playwright's Chromium is unsupported (macOS 12), prefix `E2E_BROWSER_CHANNEL=chrome`, and
  API e2e with `PDF_BROWSER_CHANNEL=chrome` (one test prints a PDF; so does the worker).
- After changing an API DTO or endpoint: `pnpm api-client:generate` (CI fails if stale).
- Storybook: `pnpm --filter @storeapp/web storybook` (port 6006).
- Migrations (in `apps/api`): `pnpm db:migration:generate src/database/migrations/<Name>`,
  `pnpm db:migrate`, `pnpm db:migrate:revert`, `pnpm db:migrations:show`, and
  `pnpm db:migration:check` (fails if entities and schema differ).
- API e2e tests use the `storeapp_test` database and Redis DB 15, never development data.
- New dependency build scripts must be approved in `pnpm-workspace.yaml` (`allowBuilds`).
  pnpm refuses packages published less than a day ago; pin an older version, don't bypass it.
- `pnpm db:seed` inserts base data that is missing (store settings, permissions, system
  roles, and the first SUPER_ADMIN from `SEED_SUPERADMIN_*`, who must change the
  temporary password at first sign-in). Idempotent; it never overwrites edited data.
- `pnpm db:seed:demo` (after `db:seed`) adds the clothing and perfume demo catalogs, with
  shipping zones and coupons. Never for a real store. Run the worker (`pnpm dev`) to get the picture sizes.

## Workflow

- Work one phase of [docs/08-implementation-plan.md](docs/08-implementation-plan.md) at a
  time, on a branch per phase. A phase is done only when its "Done when" criteria pass.
- Every change ships with its tests, Swagger docs, Storybook stories (for reusable
  components) and translations in both languages.
- Commit messages follow Conventional Commits (`feat(orders): …`, `fix(api): …`, `docs: …`).
