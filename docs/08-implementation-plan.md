# 08 · Phased implementation plan

Each phase is small enough to build, review and test on its own, ends with something
runnable, and adds tests for what it builds. **Done** means: lint + type-check + unit +
API e2e green in CI, migrations apply on an empty DB, Swagger documents the new endpoints,
new reusable components have Storybook stories (light/dark × LTR/RTL), new UI strings exist
in `en.json` and `ur.json`.

Real integrations that wait on vendor docs (Rapid Gateway, PostEx, TCS) are separate
phases **L1–L3** at the end; everything before them runs on mock providers.

## Milestone A — Foundations

### Phase 0 · Repo and tooling
- pnpm + Turborepo, `apps/api`, `apps/web`, `packages/shared`, `packages/config`.
- Docker Compose: Postgres, Redis, SeaweedFS (S3-compatible; MinIO images are no longer published), Mailpit. DB roles `app_owner` / `app_rw`.
- ESLint/Prettier/stylelint, Husky + lint-staged, commit conventions.
- GitHub Actions: install, lint, type-check, unit test, build.
- **Done when**: `pnpm dev` starts both apps; CI green on an empty skeleton.

### Phase 1 · API core
- Config validation, TypeORM data source + migration scripts (`synchronize: false`),
  pino logging with request IDs (cls), response envelope, global exception filter, error
  code enum, Swagger setup, Helmet, throttler (Redis), health endpoints, Sentry with
  scrubbing, idempotency middleware, `StateMachineService` + shared transition tables.
- Worker entry point with BullMQ wiring and Bull Board (dev only).
- **Done when**: health/ready checks pass; a test error appears in Sentry scrubbed;
  migration check job in CI.

### Phase 2 · Audit log and settings
- `audit_logs` partitioned table, trigger + privileges (append-only), TypeORM
  subscriber, `@Audit()` interceptor, redaction.
- `store_settings` singleton, theme schema + defaults (palette from doc 10), Redis cache.
- **Done when**: changing settings writes an audit entry with a diff; UPDATE/DELETE on
  `audit_logs` fails at DB level (test).

### Phase 3 · Staff auth and RBAC
- Staff login, refresh rotation in Redis, logout, lockout, password reset/invite emails
  (Mailpit), permissions seed, roles CRUD, staff CRUD, deactivate → tokens revoked,
  `perms_version`, permission guard, SUPER_ADMIN seed.
- Audit viewer API (filter, diff, CSV export).
- **Done when**: API e2e proves deactivation kills access immediately and permission
  guards reject; audit entries for login/failed login/logout.
- **Built**: `test/staff-admin.e2e-spec.ts` (deactivation, role and permission changes,
  guards, roles), `test/staff-auth.e2e-spec.ts` (sign-in, lockout, refresh, logout, CSRF,
  password flows and their audits), `test/admin-settings.e2e-spec.ts`,
  `test/audit-viewer.e2e-spec.ts`. Admin screens for these APIs come in Phase 4.

### Phase 4 · Web foundations
- Next.js App Router, `next-intl` (`/en`, `/ur`), AntD registry SSR, theme cookie,
  CSS vars from settings, SCSS partials, fonts (Poppins, Nunito, Urdu), RTL.
- Redux Toolkit per-request store + RTK Query base API (CSRF header, refresh handling),
  Sentry web.
- Clay component kit (`ClayCard`, `ClayButton`, `ClayInput`, `ClayChip`) + Storybook with
  theme × direction × locale decorators.
- Admin shell: login, permission-aware layout/menu, staff & roles screens, settings
  screens (operational vs store/theme), audit log viewer.
- **Done when**: no style flicker on SSR in light/dark/RTL (Playwright screenshot test);
  admin can log in and manage staff.
- **Built**: `apps/web` (`proxy.ts` for the `/api/v1` proxy, locale routing and the
  admin sign-in redirect; settings-driven theme with no flicker; fonts; RTK Query base
  API; Sentry), the clay kit, and admin screens for sign-in, password reset, invites,
  forced password change, staff, roles, settings (operational / store / theme) and the
  audit log (filters, diff, CSV export). Storybook stories for every reusable component
  plus `Foundations/Nastaliq stress`. Tests: `e2e/tests/ssr-no-flicker.spec.ts`,
  `admin-staff.spec.ts` and `theme-switch.spec.ts` (Playwright, new `e2e` package and CI
  step); web unit tests (theme maths, base query refresh, Sentry scrubbing, Yup schemas,
  message parity). Settings limits, patterns and the SLA status list moved to
  `packages/shared` (the API now rejects unknown `stageSlaMinutes` keys);
  `packages/api-client` is generated from the API. Still open: automated screenshot
  comparison of the Nastaliq stress story; axe checks arrive with the storefront pages
  (Phase 8).

## Milestone B — Catalog

### Phase 5 · Categories and attributes
- Categories tree (ltree), attributes + values, category attribute assignment
  (VARIANT/SPEC, inheritance rules), bilingual fields, publish rules.
- Admin screens with side-by-side EN/UR fields.
- **Done when**: clothing and perfume attribute sets can be modelled from the UI.
- **Built**: `modules/catalog` (tree, attributes, values, assignment, publish rules; details
  in doc 02 §4), the `category` state machine, admin screens
  `/admin/catalog/categories` and `/admin/catalog/attributes`, and `BilingualField`. Tests:
  `apps/api/test/catalog.e2e-spec.ts` (tree, moves at once, Urdu rule, role conflicts,
  permissions) and `e2e/tests/catalog.spec.ts` (models both sets from the UI). Later:
  category images (Phase 6), demo catalog seeds (Phase 7), `/store/categories` and its
  cache (Phase 8).

### Phase 6 · Media pipeline
- Upload endpoint (magic bytes, limits), private originals, `images` processing job
  (sharp renditions + blur), storage service, delete job, `next/image` custom loader.
- **Done when**: uploading a JPEG with EXIF rotation produces correct, metadata-free
  renditions; unit tests for size selection; no upscaling.
- **Built**: `modules/storage` (S3 and mock), `modules/media` (upload, processing, purge,
  sweep), the `image` state machine, `MediaImage` and the admin `ImageUpload`, category
  images in the API and the admin screens, and foreign keys and checks for the settings'
  logos. Tests: `image-file.spec.ts` (EXIF, metadata, sizes),
  `apps/api/test/media.e2e-spec.ts` (api and worker together on mock storage) and
  `e2e/tests/images.spec.ts` (upload through the page and proxy). Later: logo upload in the
  settings screen together with showing logos in the store header, alt text editing
  (Phase 7), signed URLs (Phase 13).

### Phase 7 · Products and variants
- Products CRUD, specs, variant axes, cartesian variant generation with preview, edit/
  disable combinations, variant images, publish validation (Urdu complete, required
  specs, ≥ 1 active priced variant), "missing Urdu" filter.
- Inventory ledger (`InventoryService`, movements, manual adjustments with reason,
  nightly ledger check), low-stock thresholds.
- Seed script: clothing + perfume demo data (en/ur).
- **Done when**: seeded store has both demo catalogs; concurrent stock decrement test
  never goes below zero.
- **Built**: products and variants in `modules/catalog` and `modules/inventory` (details in
  doc 02 §4 and §5), the `product` and `product_variant` state machines, the
  `inventory-ledger` job, alt text editing, and the admin screens
  `/admin/catalog/products`, `/admin/catalog/products/:id` and `/admin/inventory`.
  `pnpm db:seed:demo` adds the clothing and perfume catalogs (12 products). Tests:
  `apps/api/test/products.e2e-spec.ts`, `inventory.e2e-spec.ts` (40 sales of 10 units at
  once leave exactly 0), `demo-seed.e2e-spec.ts` and `e2e/tests/products.spec.ts` (draft to
  published from the UI). Later: search columns (Phase 8), committed stock (Phase 11).

### Phase 8 · Storefront catalog
- Home (banners placeholder), category listing with **dynamic filters + facet counts**,
  product page (variant picker, gallery, specs), search (FTS en/ur + trigram), sorting,
  ISR + on-demand revalidation, SEO meta, JSON-LD, hreflang, sitemap, robots.
- **Done when**: Lighthouse SEO ≥ 95 on product page; filters for perfume and clothing
  categories come only from attributes.
- **Built**: API modules `storefront`, `search` and `web-cache` (doc 01 §7–8, doc 05);
  pages `/`, `/c/:slug`, `/p/:slug` and `/search` with URL-driven filters, a variant
  picker for any axes, search suggestions, `sitemap.xml` and `robots.txt`. Lighthouse 12 on
  the demo product pages (en and ur): SEO 100, accessibility 100. Tests:
  `apps/api/test/storefront.e2e-spec.ts`, `e2e/tests/storefront.spec.ts` (with axe checks)
  and unit tests for URL parameters, variant choice and structured data. The home banner is
  a fixed welcome until Phase 19. Later: best-selling order
  (needs orders). Open: Lighthouse **performance** on a simulated phone is about 50, mostly
  shared JavaScript (Ant Design, Redux, Sentry) on every page.

## Milestone C — Selling

### Phase 9 · Customer auth and messaging/email infrastructure
- `MessagingProvider` (mock + Twilio SMS + Twilio WhatsApp fallback), templates (en/ur),
  `message_logs`, status callbacks; `EmailProvider` (SMTP/mock + chosen provider).
- Customer register/login by email+password and phone OTP, verification links, password
  reset, rate limiting/lockout, account profile + addresses, guest-order linking.
- **Done when**: OTP + email flows covered by API e2e with mock providers; fallback to
  WhatsApp tested with a simulated SMS failure.
- **Built**: API modules `customers`, `messaging`, `webhooks` and `geography` (the `cities`
  table and its seed moved here from Phase 10, because addresses need it), customer sessions
  and codes in `auth`, Twilio, mailbox and SES providers (doc 01 §5, doc 05, doc 07 §3–4);
  pages `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`,
  `/account`, `/account/addresses` and `/admin/message-templates`. Tests:
  `apps/api/test/{customer-auth,account,messaging}.e2e-spec.ts` (codes, links, limits,
  lockout, ownership, delivery reports, fallback), `e2e/tests/customer-account.spec.ts` and
  `e2e/tests/message-templates.spec.ts` (with axe checks), unit tests for the providers,
  signature check, renderer and forms.
- **Later**: guest orders are linked in Phase 11, when there are orders;
  `CustomerIdentifierVerifiedEvent` is already published for it. Customer admin screens and
  suspending: Phase 19. A screen for `message_logs` and account deletion are not built yet.
  Before launch: Twilio account, sender ID, approved WhatsApp templates and their Content
  SIDs, SES domain; none of the real providers has been tried against a live account.

### Phase 10 · Cart, shipping fees, coupons
- Guest cart (Redis) and customer cart (PG), merge on login.
- City admin, shipping zones, default fee, free-shipping threshold (cities exist since Phase 9).
- Coupon engine (all rules from the brief) + `pricing` totals engine with allocation.
- **Done when**: pricing engine has table-driven unit tests for every coupon rule and
  rounding; cart merge tests.
- **Built**: API modules `shipping`, `coupons`, `pricing` and `cart`, city admin in
  `geography` (rules: doc 11 §11–12); "Add to cart" on the product page, the cart link with its
  count, `/cart`, `/admin/coupons` and `/admin/shipping`; demo zones and coupons. Tests:
  `pricing-engine.spec.ts` and `cart-merge.spec.ts` (table-driven), `allocate.spec.ts`,
  `apps/api/test/{cart,coupons,shipping}.e2e-spec.ts`, `e2e/tests/cart.spec.ts` (with axe
  checks) and unit tests for the forms.
- **Later**: Phase 11 uses `PricingService.quote()` for the checkout quote and the order,
  redeems coupons and gives them back, and enables the "Checkout" button, which is disabled
  with a note until then.

### Phase 11 · Checkout, orders, COD and mock online payment
- Quote endpoint, checkout phone OTP token (ONLINE and COD), place order (idempotent, transactional stock decrement,
  order number counter, bilingual snapshots), reservations (Redis + delayed jobs +
  sweeper), `PaymentProvider` + mock provider, payment attempts, webhooks with dedupe,
  pending-payment verify job, retry payment / switch to COD, customer cancel.
- COD rules (fee, max value), phone risk profiles, block/flag, risk signals and scoring.
- Order confirmation messages + public tracking page (masked) + lookup by order no. + phone.
- **Done when**: Playwright: ONLINE success (with OTP), ONLINE failure → retry → success,
  ONLINE failure → switch to COD, COD with OTP; expiry job cancels and restocks.
- **Built**: API modules `checkout`, `orders`, `payments` and `cod`, with the queues `payments`
  and `reservations` (rules: doc 11 §1–3); the mock gateway with its page; the messages
  `ORDER_CONFIRMATION` and `ORDER_CANCELLED`. Web: `/checkout`, `/checkout/return`,
  `/order/<number>`, `/track`, `/account/orders`, `/admin/phone-risk`; committed and on-shelf
  stock in the inventory list; the setting "review first orders above". Guest orders move to
  the account that proves their phone or email. Tests: unit tests for the COD rules, order
  views, cookie and forms; API e2e for checkout, payments, webhooks, expiry, tracking and phone
  risk; `e2e/tests/checkout.spec.ts` (the four journeys above, cancelling, tracking, account).
- **Later**: Phase 12 brings the admin order screens, confirming, and the risk signal "not
  reached on the call". Until then an ADMIN has no screen for orders, and COD orders cancel
  themselves after 72 hours. Refunds (Phase 16) work through payments marked `NEEDS_REFUND`
  and paid orders that customers cancel. Refusals and deliveries are counted once there are
  shipments. Rapid Gateway: L1.

## Milestone D — Operations

### Phase 12 · Order administration
- Admin order list/detail/timeline, confirm with courier serviceability (mock courier
  coverage), courier city overrides + sync job, editing rules per stage with dry-run
  preview and balance handling, cancellation, holds, internal notes.
- **Done when**: API e2e for every edit-rule row in doc 11 §6.
- **Built**: API module `couriers` (`CourierProvider` with the mock and two stubs, coverage,
  overrides, the `courier-city-sync` queue) and the admin side of `orders`: the search, queue
  counts, detail and timeline, confirming, editing with its preview (`OrderEditService`, rules
  in `packages/shared/orders/order-admin.ts`), cancelling, holds, notes and calls (the risk
  signal `UNREACHABLE`), sending the tracking link again. Tables `couriers`,
  `courier_city_coverage`, `order_edits`, `order_notes`; the messages `ORDER_UPDATED` and
  `ORDER_TRACKING_LINK`. Web: `/admin/orders`, `/admin/orders/<id>` (confirm, edit, hold,
  cancel, notes, history) and `/admin/couriers`; calls not answered on `/admin/phone-risk`.
  Tests: unit tests for the edit rules, balances, serviceability, staff discounts in the pricing
  engine and the forms; API e2e `order-edits` (every row of doc 11 §6, money, coupon, lines,
  races), `admin-orders`, `couriers`, and the nightly sync in `worker`;
  `e2e/tests/order-admin.spec.ts` (coverage override, then confirm, edit, hold, call, cancel).
- **Later**: Phase 15 brings the re-attempt that `ORDER_EDIT_REATTEMPT_ONLY` points to. Phase 16 pays out
  `refundDue`. Changing the courier without a new city, courier activation and status mappings
  (SA) come with the courier phases (L2, L3). A payment link for a balance needs Rapid Gateway
  (L1).

### Phase 13 · Fulfillment and booking
- Fulfillment tasks, queues, claim/release/assign, separation of duties, pick/verify
  checklists (scan-ready), mismatch → re-pick, issues → ON_HOLD resolutions.
- `CourierProvider` + mock courier: booking on pack, failed bookings list, labels.
- Documents: invoice, packing slip (en/ur PDFs).
- **Done when**: Playwright full fulfillment flow incl. mismatch path and a booking
  failure + retry.
- **Built**: API modules `fulfillment` (tasks, checklists, mismatch, issues and their
  resolution), `shipments` (booking and label jobs, failed bookings, changes the courier agreed
  to) and `documents` (invoice and packing slip, Chromium in the worker). Confirming opens the
  PICK task; edits, holds and cancelling end or resume tasks and settle the booking first.
  Tables `fulfillment_tasks`, `fulfillment_task_items`, `fulfillment_issues`, `shipments`,
  `shipment_packages`. Web: `/admin/fulfillment/<stage>`, `/admin/fulfillment/tasks/<id>`,
  `/admin/shipments`, and the Warehouse and Shipment cards of an order. Decisions: doc 11 §5–6.
  Tests: unit tests for the stage rules, templates, scanning and forms; API e2e `fulfillment`,
  `shipments`, `documents`, `order-edits` and `worker` (prints with real Chromium);
  `e2e/tests/fulfillment.spec.ts`.
- **Later**: Phase 14 hands parcels over and tracks them. The customer's own invoice download
  (`/account/orders/:orderNumber/invoice`). Real bookings need the courier phases (L2, L3).

### Phase 14 · Handover, tracking and notifications
- Pickup manifests (scan/select, PDF), handover → HANDED_TO_COURIER, tracking polling
  job, status mapping table + unmapped status log, webhook endpoint shape, customer
  notifications for each stage, tracking page timeline.
- **Done when**: simulated courier events drive order status end-to-end to DELIVERED.

### Phase 15 · Failed delivery, re-delivery and RTO
- Delivery attempts, ADMIN decisions, max attempts, re-dispatch after RETURNED, RTO
  return auto-creation.
- **Done when**: Playwright re-delivery and RTO flows.

### Phase 16 · Returns, exchanges and refunds
- Customer and guest return requests (photos), approval, reverse pickup (mock) /
  drop-off, receive & inspect (restock / write-off), refunds (gateway mock + manual
  methods with encrypted payee details), exchanges (replacement orders), lost in transit,
  coupon and COD effects.
- **Done when**: Playwright returns flow (refund + exchange); refund maths unit tests.

### Phase 17 · COD reconciliation
- COD collected/settled transitions, ADMIN override, settlements (manual + CSV upload),
  reconciliation report with ageing.
- **Done when**: report totals verified against seeded scenario.

## Milestone E — Admin completeness and growth

### Phase 18 · Dashboard and reports
- KPIs in Karachi time, stuck orders by stage SLA, failed deliveries, pending returns,
  low stock; sales/COD/returns reports with CSV.

### Phase 19 · Content, banners, customers
- Content pages (en/ur, publish rule), banners with schedule, customer admin screens.
- Return policy page lists non-returnable categories automatically.

### Phase 20 · CSV import/export
- Products/variants/prices/stock (en/ur), validation preview with per-row errors, apply
  job, export.

### Phase 21 · Analytics
- GA4 + Meta Pixel client events, purchase dedupe; optional server-side CAPI/MP.

### Phase 22 · Privacy, hardening and launch readiness
- Account deletion/anonymization, security review (headers, CSP, rate limits), load test
  at 2× assumed scale, accessibility pass (axe in Playwright), backups + **tested
  restore**, Dockerfiles, deployment pipeline, runbooks.
- Audit log retention: detach `audit_logs` partitions older than 24 months and export them
  to cold storage (partition creation is already built in Phase 2).
- Review `CLAUDE.md` and `docs/conventions/*` (written on docs approval, 2026-12-19) and
  bring them up to date with what was actually built.

## Later phases (blocked on vendor documentation)

| Phase | Scope | Blocked on |
|---|---|---|
| **L1 · Rapid Gateway** | Implement `RapidPaymentProvider` (create, verify, webhook signature, refunds), sandbox tests, go-live checklist | Answers to the payment questions in [07 §1](07-integrations.md#1-payment-gateway-rapid-gateway--placeholder) |
| **L2 · PostEx** | `PostExProvider`: auth, cities sync, booking, label, tracking, cancel, re-attempt/RTO/reverse pickup if supported, COD settlement, status mappings | PostEx API docs + UAT credentials |
| **L3 · TCS** | `TcsProvider`: same scope | TCS developer portal access + UAT |
| L4 · Local SMS gateway (optional) | Drop-in `MessagingProvider` | Choice of aggregator |

## Suggested order of review checkpoints

1. After Phase 4: look-and-feel review (clay storefront kit, admin shell, RTL).
2. After Phase 8: catalog demo with both clothing and perfume.
3. After Phase 11: end-to-end checkout demo.
4. After Phase 15: operations walkthrough with the warehouse team.
5. After Phase 22: launch readiness review.
