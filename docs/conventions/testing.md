# Testing conventions

Design background: [08-implementation-plan.md](../08-implementation-plan.md) ("Done when"
criteria per phase).

## What "done" means for every phase

Lint, type-check, unit tests and API e2e pass in CI; migrations apply on an empty DB;
Swagger documents the new endpoints; new reusable components have Storybook stories
(light/dark × LTR/RTL); new UI strings exist in both `en.json` and `ur.json`.

## Test layers

| Layer | Tool | Where | Covers |
|---|---|---|---|
| Unit | Jest | `*.spec.ts` next to the code; `packages/shared`; `apps/web/src` | Services, pricing/coupon/refund maths, state-machine tables, helpers; on the web: theme maths, base query, Yup schemas, message parity |
| API e2e | Jest + supertest | `apps/api/test/` | Endpoints against real Postgres and Redis (Docker), mock providers |
| Component | Storybook | `*.stories.tsx` next to the component | Visual states; light/dark × LTR/RTL × en/ur |
| Browser e2e | Playwright | `e2e/` | SSR without flicker, admin and customer sign-in, catalog, storefront, checkout (ONLINE with mock gateway, COD with OTP), order administration, fulfillment; later re-delivery, returns |

## Rules

- Every new service method gets unit tests; every new endpoint gets at least one API e2e
  test for success, validation failure and permission/ownership failure.
- Money logic (pricing, coupons, allocation, refunds) uses **table-driven tests** covering
  rounding and edge cases.
- Each state-machine transition table has tests for allowed and rejected transitions.
- Concurrency-sensitive code (stock decrement, claims, order numbers) has a test that runs
  parallel requests and checks the invariant (stock never below zero, one claim wins).
- Separation of duties and immediate access revocation are tested at the API level.
- Audit: tests assert that audited actions write an entry and that UPDATE/DELETE on
  append-only tables fail at the DB level.
- Time-dependent logic fakes the clock and asserts Asia/Karachi behaviour (day
  boundaries near midnight Karachi time).
- Tests use mock providers only; never call a real external service.
- Tests never depend on each other or on run order; each API e2e suite resets its data.
  Store settings outlive a run (the browser tests change them): a suite whose amounts depend on
  a fee sets it in `beforeAll`, and a suite that adds shipping zones removes them afterwards.
- Do not weaken, skip or delete a failing test to get green CI. Fix the code or explain
  why the test is wrong.

## API e2e harness (apps/api/test)

- `pnpm test:e2e` builds the API, then `test/support/global-setup.js` migrates the test
  database and flushes the test Redis DB. It refuses to run unless the database name ends
  in `_test`.
- `createTestApp(config?)` boots the real `AppModule` with `configureApp()`, plus
  test-only routes in `test/support/e2e-test.controller.ts`; `config` overrides env values
  for one suite (e.g. a low `AUTH_THROTTLE_LIMIT`).
- The global setup also clears the catalog, staff, roles and link tokens and re-runs the seeds, so every
  run starts from the seeded permissions, system roles and SUPER_ADMIN.
- Staff helpers live in `test/support/staff.ts`: `createStaff` / `createRole` (SQL
  fixtures, so they write no audit entries), `signIn` → a `StaffSession` that keeps the
  cookies and sends the CSRF header, `lastStaffEmail` (the queued email job, to follow
  invite and reset links) and `auditEntries`. Use a fresh staff user per test.
- Customer helpers live in `test/support/customers.ts`: `signInByPhone`, `registerByEmail`,
  `lastMessage` (the queued message with its code or link) and `uniquePhone`. One phone or
  address gets one message a minute, so use a fresh one per test.
- Catalog helpers live in `test/support/catalog.ts` (`assignAttributes`,
  `createSimpleProduct`, `createImage`, …). They go through the API where that is cheap, so
  the records are valid.
- Order administration helpers live in `test/support/admin-orders.ts`: `placeOrder` (through
  the checkout; online orders are paid), `adminOrder`, `syncMockCourier` (what the nightly job
  does), `mockCourier(app).cities` / `.unreachable` to change what the mock courier answers, and
  `forceStatus`, a SQL fixture for the statuses the API cannot reach yet (the courier's).
  Only tests move orders that way.
- Warehouse helpers live in `test/support/fulfillment.ts`: `Warehouse.open(app)` hires a picker,
  verifier and packer; `warehouse.advance(orderId, status)` takes an order to any status up to
  READY_FOR_COURIER the way staff do.
- PDFs: `PDF_RENDERER=mock` in tests, except one test of the worker suite that prints with real
  Chromium. Where Playwright's Chromium is unsupported (macOS 12), run the suite with
  `PDF_BROWSER_CHANNEL=chrome`.
- The mock gateway has a payment page: follow `payment.redirectUrl` and its links to pay,
  decline or cancel. Move an order's `reservation_expires_at` into the past with SQL, then call
  the expiry service or let the worker suite's job run.
- External services are never called. Sentry tests use a capturing transport.

## Browser e2e harness (e2e/)

- `pnpm test:browser` from the root, after `pnpm build` (it runs the **built** API and web
  app). `global-setup.ts` runs the API's e2e global setup first (test database, Redis DB
  15, seeds), then Playwright starts the API on port 3101 and `next start` on 3100.
- Tests run in order with one worker: they share one database. Files run alphabetically and
  `admin-staff.spec.ts` must stay first: it tests the seeded SUPER_ADMIN's temporary password,
  which `signInAsSuperAdmin()` replaces for everyone after it. A suite that changes data
  other runs depend on uses `test.describe.configure({ mode: 'serial' })`, and values it
  saves are unique per run (settings persist between runs).
- Locally on a machine Playwright's Chromium doesn't support (e.g. macOS 12), run with
  `E2E_BROWSER_CHANNEL=chrome` to use the installed Google Chrome. CI uses Chromium.
- No worker runs: after changing the catalog, call `refreshStorefront()` or the storefront
  shows its cached data. `expectAccessible(page)` runs axe (WCAG 2.1 A and AA); use it on
  every new customer-facing page, in both languages and themes. `expectNoOverflow(page)` checks
  that nothing is wider than the screen; run it at 360 px.
- Ant Design and Next.js both render `role="alert"` elements (Next's route announcer):
  filter alert locators by text.

## Fixtures and data

- Use the seed scripts plus small factories for test data; no shared mutable fixtures.
- Playwright signs in as the seeded SUPER_ADMIN (`signInAsSuperAdmin()` in
  `e2e/tests/support.ts`) and creates records a test needs but does not test with
  `callApi()`. `lastMessage()` reads the newest queued code or link. `createProduct()` and `addToCart()`
  get a shopper ready to check out. No worker runs, so the mock courier's city list is never
  fetched: allow it for a city first (the couriers screen, or `PUT /admin/couriers/:id/coverage/:cityId`).
  `hireStaff(admin, request, roleCode, name)` invites somebody with one role and accepts for
  them. `placeCodOrder()` orders as a guest: use another phone for each order, because a new code
  for the same one takes a minute. `POST /test/shipments/run` books what waits, as the worker
  does (`{rejects: '…'}` lets the mock courier refuse).

## UI checks

- Playwright screenshot tests for SSR without style flicker in light/dark and RTL.
- axe accessibility checks on key storefront pages.
- "Nastaliq stress" stories for text-heavy components (`Foundations/Nastaliq stress`).
- Web unit tests run in Jest's node environment; `src/lib/api/base-query.spec.ts` shows
  how to fake `fetch` and relative `Request` URLs.

## CI

Pipeline order: lint → type-check → unit → build → migration check (empty DB and previous
release schema) → seeds and demo seed, twice each → API e2e → Playwright e2e. Also checks that generated API types are not
stale (`pnpm api-client:generate` + `git diff --exit-code`), that Storybook builds, and
that `en.json` / `ur.json` keys match (a web unit test).
