# 06 · Monorepo folder structure

```
storeapp/
├─ apps/
│  ├─ api/                         NestJS (HTTP + worker from one codebase)
│  └─ web/                         Next.js (storefront + admin)
├─ packages/
│  ├─ shared/                      Framework-free shared code
│  ├─ api-client/                  Generated OpenAPI types (do not edit by hand)
│  └─ config/                      eslint, prettier, tsconfig bases
├─ docker/
│  ├─ docker-compose.yml           postgres, redis, seaweedfs (S3), mailpit (dev)
│  └─ postgres/init/               roles: app_owner (migrations), app_rw (runtime)
├─ e2e/                            Playwright (checkout, fulfillment, re-delivery, returns)
├─ docs/                           Design docs (this folder) + docs/conventions/
├─ .github/workflows/              ci.yml, deploy.yml, restore-test.yml
├─ CLAUDE.md                       Project rules for Claude Code (links to docs/conventions/)
├─ turbo.json
├─ pnpm-workspace.yaml
└─ package.json
```

## `packages/shared`

```
packages/shared/src/
├─ constants/
│  ├─ timezone.ts                  BUSINESS_TZ = 'Asia/Karachi'
│  ├─ limits.ts                    field lengths, qty limits, OTP rules, upload limits
│  ├─ regex.ts                     phone, SKU, slug patterns
│  └─ locales.ts                   ['en', 'ur'], dir map
├─ enums/                          OrderStatus, PaymentStatus, ShipmentStatus, ReturnStatus,
│                                  TaskStatus, MovementType, AttributeType, ErrorCode …
├─ state-machines/                 transition tables for each machine (+ tests)
├─ permissions/                    permission codes, default role → permissions map
├─ money/                          minor-unit helpers, allocation (largest remainder)
├─ phone/                          E.164 normalization (libphonenumber-js)
├─ dates/                          Karachi business-day helpers (dayjs)
├─ theme/                          ThemeTokens type + JSON schema, default palettes
├─ audit/                          redaction key list
└─ index.ts
```
Rule: no NestJS, React or TypeORM imports here. Both Yup schemas (web) and class-validator
DTOs (api) import limits/regex from here.

## `apps/api`

```
apps/api/
├─ src/
│  ├─ main.ts                      HTTP bootstrap (Swagger, pipes, filters, Helmet)
│  ├─ worker.ts                    BullMQ processors + repeatable jobs
│  ├─ app.module.ts / worker.module.ts
│  ├─ core/                        config, database, redis, logger, cls context, sentry,
│  │                               filters, interceptors, guards, decorators, idempotency,
│  │                               rate-limit, pagination, state-machine service
│  ├─ modules/
│  │  ├─ auth/
│  │  ├─ staff/
│  │  ├─ customers/
│  │  ├─ settings/
│  │  ├─ audit/
│  │  ├─ catalog/
│  │  │  ├─ categories/  attributes/  products/  variants/
│  │  │  ├─ catalog.module.ts
│  │  ├─ media/
│  │  ├─ inventory/
│  │  ├─ search/
│  │  ├─ cart/
│  │  ├─ pricing/
│  │  ├─ coupons/
│  │  ├─ shipping/
│  │  ├─ checkout/
│  │  ├─ orders/
│  │  ├─ payments/
│  │  │  ├─ providers/
│  │  │  │  ├─ payment-provider.interface.ts
│  │  │  │  ├─ mock/                     sandbox provider for dev + e2e
│  │  │  │  └─ rapid/                    placeholder until docs arrive
│  │  │  └─ …
│  │  ├─ cod/
│  │  ├─ fulfillment/
│  │  ├─ couriers/
│  │  │  └─ providers/  courier-provider.interface.ts, mock/, postex/, tcs/
│  │  ├─ shipments/
│  │  ├─ returns/
│  │  ├─ refunds/
│  │  ├─ messaging/
│  │  │  └─ providers/  messaging-provider.interface.ts, twilio-sms/, twilio-whatsapp/, mock/
│  │  ├─ email/
│  │  │  └─ providers/  email-provider.interface.ts, ses|resend/, smtp/ (mailpit), mock/
│  │  ├─ documents/                    PDF templates (en/ur)
│  │  ├─ content/
│  │  ├─ analytics/
│  │  ├─ imports/
│  │  ├─ dashboard/
│  │  └─ health/
│  │
│  │  each module:  *.module.ts, controllers/ (store|account|admin split),
│  │                services/, entities/, dto/, processors/ (BullMQ), events/,
│  │                *.spec.ts next to the service
│  ├─ database/
│  │  ├─ data-source.ts             TypeORM CLI data source
│  │  ├─ migrations/                timestamped, never edited after merge
│  │  └─ seeds/                     superadmin, roles, cities, couriers, clothing, perfume
│  └─ i18n/                         server-side message strings for SMS/email/PDF defaults
├─ test/                            API e2e (supertest) with a real Postgres/Redis
├─ Dockerfile
└─ .env.example
```

## `apps/web` (App Router)

```
apps/web/
├─ src/
│  ├─ app/
│  │  ├─ [locale]/
│  │  │  ├─ layout.tsx               <html lang dir>, fonts, theme CSS vars, providers
│  │  │  ├─ (store)/                 Claymorphism storefront
│  │  │  │  ├─ page.tsx              home
│  │  │  │  ├─ c/[...slug]/          category listing + filters
│  │  │  │  ├─ p/[slug]/             product page
│  │  │  │  ├─ search/
│  │  │  │  ├─ cart/  checkout/  order/[orderNumber]/
│  │  │  │  ├─ track/[token]/  track/  (lookup)
│  │  │  │  ├─ account/              profile, addresses, orders, returns
│  │  │  │  ├─ auth/                 login, register, verify, reset
│  │  │  │  └─ pages/[slug]/         content pages
│  │  │  └─ admin/                   standard Ant Design admin (protected)
│  │  │     ├─ layout.tsx            permission-aware menu, no analytics
│  │  │     ├─ login/
│  │  │     ├─ dashboard/  orders/  fulfillment/{pick,verify,pack,handover}/
│  │  │     ├─ shipments/  returns/  refunds/  cod/  risk/
│  │  │     ├─ catalog/{products,categories,attributes}/  inventory/  imports/
│  │  │     ├─ coupons/  shipping/  content/  customers/
│  │  │     └─ settings/  staff/  roles/  audit-logs/  system/
│  │  ├─ api/revalidate/route.ts     on-demand ISR (secret)
│  │  ├─ api/health/route.ts
│  │  ├─ sitemap.ts  robots.ts
│  ├─ components/
│  │  ├─ clay/                       ClayCard, ClayButton, ClayInput, ClayChip … (+ stories)
│  │  ├─ store/                      ProductCard, FilterPanel, VariantPicker, CartDrawer …
│  │  ├─ admin/                      BilingualField, StatusTag, Timeline, PermissionGate …
│  │  └─ common/                     Price, Money, PhoneInput, LocaleSwitch, ThemeSwitch
│  ├─ features/                      Redux slices + RTK Query endpoints by domain
│  ├─ store/                         makeStore(), StoreProvider (per request)
│  ├─ forms/                         Yup schemas built from @storeapp/shared limits
│  ├─ i18n/
│  │  ├─ routing.ts  request.ts      next-intl config
│  │  └─ messages/  en.json  ur.json
│  ├─ theme/
│  │  ├─ antd-theme.ts              settings tokens → AntD ThemeConfig (light/dark, RTL)
│  │  └─ css-vars.ts                settings tokens → CSS custom properties
│  ├─ styles/
│  │  ├─ _tokens.scss               maps CSS vars to SCSS names (no hex values)
│  │  ├─ _mixins.scss  _breakpoints.scss  _clay.scss  _typography.scss
│  │  └─ globals.scss
│  ├─ lib/                          api fetch wrapper, image loader, analytics, sentry
│  └─ middleware.ts                 locale routing, admin auth redirect
├─ .storybook/                      decorators: theme (light/dark) × direction (LTR/RTL)
├─ sentry.*.config.ts
├─ next.config.ts                   standalone output, rewrites /api → API
├─ Dockerfile
└─ .env.example
```

## `e2e/`

```
e2e/
├─ fixtures/                        seeded data helpers, staff logins per role
├─ checkout-online.spec.ts          OTP + mock gateway: success, failure → retry, switch to COD
├─ checkout-cod.spec.ts             OTP flow (mock SMS reads code from test endpoint)
├─ fulfillment.spec.ts              confirm → pick → verify (mismatch path) → pack → handover
├─ redelivery.spec.ts               failed delivery → re-attempt → delivered; RTO path
├─ returns.spec.ts                  request → approve → receive → inspect → refund / exchange
└─ playwright.config.ts             runs against docker compose + mock providers
```
Mock providers expose test-only endpoints (enabled only when `NODE_ENV=test`) to read the
last OTP, simulate gateway results and push courier tracking events.
