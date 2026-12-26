# 01 · Architecture

> Status: **approved 2026-12-19**. Items marked **[ASSUMPTION]** are my choices where the
> brief was silent; items marked **[DECISION NEEDED]** are collected in
> [09-risks-and-decisions.md](09-risks-and-decisions.md).

## 1. System overview

```mermaid
flowchart LR
  subgraph Client
    B[Browser<br/>storefront + admin]
  end
  subgraph Web["apps/web (Next.js, App Router, SSR/ISR)"]
    RSC[Server components<br/>+ route handlers]
    CC[Client components<br/>Redux Toolkit / RTK Query<br/>Formik + Yup, Ant Design]
  end
  subgraph API["apps/api (NestJS)"]
    HTTP[HTTP process<br/>REST /api/v1 + Swagger]
    WK[Worker process<br/>BullMQ processors + schedulers]
  end
  PG[(PostgreSQL<br/>source of truth)]
  RD[(Redis<br/>cache, carts, reservations,<br/>tokens, OTP, rate limits, queues)]
  S3[(S3-compatible storage<br/>images, labels, PDFs)]
  EXT[[Payment gateway · PostEx · TCS<br/>Twilio SMS/WhatsApp · Email<br/>GA4 · Meta · Sentry]]

  B --> RSC
  B --> CC
  CC -- "/api/* rewrite (same origin)" --> HTTP
  RSC -- "internal URL" --> HTTP
  HTTP --> PG
  HTTP --> RD
  WK --> PG
  WK --> RD
  HTTP --> S3
  WK --> S3
  WK --> EXT
  HTTP --> EXT
  EXT -- webhooks --> HTTP
```

**Style: modular monolith.** One NestJS codebase with clear domain modules (catalog,
orders, fulfillment, shipping, payments, returns…), deployed as **two processes from the
same image**:

| Process | Entry point | Responsibility |
|---|---|---|
| `api` | `main.ts` | HTTP API, webhooks, Swagger. Enqueues jobs; never runs slow work inline. |
| `worker` | `worker.ts` | BullMQ processors and repeatable (cron) jobs: messaging, email, images, courier polling and city sync, pending-payment checks, reservation expiry, reconciliation. |

Why not microservices: one brand per deployment, ~500 orders/day. A monolith with module
boundaries is simpler to build, test and operate, and the worker split already isolates
slow/external work. Modules talk through services and domain events (NestJS
`EventEmitter2` in-process; BullMQ when work must survive a restart).

## 2. Monorepo

pnpm workspaces + Turborepo. Full tree in [06-folder-structure.md](06-folder-structure.md).

| Package | Purpose |
|---|---|
| `apps/api` | NestJS API + worker |
| `apps/web` | Next.js storefront + admin (admin is a protected route group in the same app) |
| `packages/shared` | Enums, status constants, state-machine transition tables, permission codes, validation limits (lengths, regexes, min/max), error codes, money/phone/date helpers. **No framework code**; consumed by both apps. |
| `packages/api-client` | Types generated from the API's OpenAPI document (`openapi-typescript`), used by web. CI fails if the generated file is stale. **[ASSUMPTION]** |
| `packages/config` | Shared ESLint, Prettier, TS configs |

Docker Compose (dev): `postgres:16`, `redis:7`, `seaweedfs` (S3-compatible; MinIO no longer publishes images), `mailpit` (catches
email), and optionally Bull Board for queue inspection.

## 3. Key technical choices

| Area | Choice | Notes |
|---|---|---|
| Next.js router | **App Router** (recommended) | Server components fit SSR/ISR, `next-intl` and per-route layouts (storefront vs admin). Ant Design works via `@ant-design/nextjs-registry`. Trade-offs in [09](09-risks-and-decisions.md#r1-app-router-vs-pages-router). |
| i18n | `next-intl`, locale-prefixed URLs `/en/…`, `/ur/…` | See [10-theme-i18n-ui.md](10-theme-i18n-ui.md#6-i18n). |
| Client data | RTK Query (part of Redux Toolkit) for client fetches/mutations; plain Redux slices for UI state (cart drawer, theme, locale) | Server components fetch directly with a typed fetch wrapper. |
| Forms | Formik + Yup; limits/regexes from `packages/shared` | Same constants used by class-validator DTOs. |
| ORM | TypeORM, migrations only, `synchronize: false` | Migrations checked in CI against a fresh DB. |
| Queues | BullMQ (`@nestjs/bullmq`) | Retries with exponential backoff, dead-letter handling via failed-job alerts. |
| Logging | `nestjs-pino` (JSON), request ID via `nestjs-cls` | Request ID returned in `X-Request-Id` and in every error body. |
| Errors | Sentry (`@sentry/nestjs`, `@sentry/nextjs`) | `beforeSend` scrubs PII/secrets; release = git SHA; source maps uploaded in CI. |
| Auth | JWT access (15 min) + rotating refresh tokens (30 days) tracked in Redis | httpOnly cookies, details below. |
| Passwords | argon2id | |
| Rate limiting | `@nestjs/throttler` with Redis storage + custom per-phone/IP limiters | |
| Phone numbers | `libphonenumber-js`, stored as E.164 (`+92…`) | |
| Dates | `dayjs` + `utc` + `timezone` plugins; `Asia/Karachi` constant in shared | |
| Images | `sharp` in the worker | See [07](07-integrations.md#images). |
| PDFs | HTML → PDF with Chromium (`playwright-core`) in the worker, `modules/documents` | Handles Urdu shaping (Nastaliq) correctly; most PDF libs do not. `PDF_RENDERER=chromium` or `mock` (tests only, refused in production); `PDF_BROWSER_CHANNEL` or `PDF_BROWSER_PATH` choose an installed browser. |
| Search | PostgreSQL full-text search + `pg_trgm` | See §8. |

## 4. API conventions

- Base path `/api/v1`. Route groups: `/store/*` (public storefront), `/account/*`
  (customer), `/admin/*` (staff), `/webhooks/*`, `/health`.
- **Response envelope**
  - Success: `{ "data": …, "meta": { "page": 1, "pageSize": 20, "total": 134 } }` (`meta` only for lists)
  - Error: `{ "error": { "code": "ORDER_NOT_EDITABLE", "message": "…", "details": [...], "requestId": "…" } }`
  - `code` values are an enum in `packages/shared` so the web can translate them.
- Global `ValidationPipe` (whitelist, forbidNonWhitelisted, transform) and a global
  exception filter that maps domain errors, TypeORM errors (unique violation → 409) and
  unknown errors (500, reported to Sentry).
- Pagination: `page`/`pageSize` for admin tables; cursor pagination for audit logs and
  movements (large tables).
- **Concurrency**: mutable aggregates (orders, variants, settings) carry a `version`
  column; admin edits send `If-Match`/`version` and get `409 VERSION_CONFLICT` if stale.
- **Idempotency**: checkout `POST /store/checkout/orders` requires an `Idempotency-Key`
  header (stored in Redis 24 h) so a double-click never creates two orders. So does
  `POST /admin/inventory/adjustments`. Keys are kept apart per staff user. A repeated request
  gets the first answer again, cookies included, so a browser that lost the answer can still
  open its order. Webhooks are idempotent by provider event ID.
- Swagger: every controller has `@ApiTags`, every DTO is documented, auth schemes
  (`staff-jwt`, `customer-jwt`), and standard error responses are declared via a shared
  decorator. Swagger UI is served at `/api/docs` in non-production, and behind
  SUPER_ADMIN auth in production. **[ASSUMPTION]**

## 5. Authentication and sessions

Two separate identities with separate tables and token audiences: **customers** and
**staff** (see [02](02-data-model.md#6-identity)). A staff token can never call customer
endpoints and vice versa.

- Access token: JWT (HS256, `JWT_ACCESS_SECRET`), 15 min, issuer `storeapp`, claims
  `sub`, `aud` (`customer`|`staff`), `sid` (session id) and `pv` (`perms_version`).
- Refresh token: opaque random value, 30 days (customers) / 12 h absolute (staff)
  **[ASSUMPTION]**. Only SHA-256 hashes are stored, in Redis:
  `sess:{id}` (hash: userId, aud, current and previous token hash, rotatedAt, expiresAt),
  `rt:{hash} → sessionId`, and the set `sess:user:{aud}:{userId}`. Rotation on every
  refresh (Lua, atomic). Presenting an old token revokes the whole session (theft
  detection), except within 10 s of the rotation, where it is two tabs racing and is only
  refused.
- Every staff request checks that the session still exists and that `pv` equals the
  user's current `perms_version` (Redis snapshot `staff:access:{id}`, 5-minute TTL, set
  only if newer, DB fallback when stale). Deactivating staff or changing their roles
  revokes all their sessions and bumps `perms_version`: access is lost on the next
  request, not after 15 minutes. If Redis is down, staff requests answer 503 rather than
  skip the check.
- **Transport**: tokens live in httpOnly cookies (`Secure` outside development/test,
  `COOKIE_SECURE`). Staff: `sa_staff_access` (Path `/api`), `sa_staff_refresh` (Path
  `/api/v1/auth/staff`, so it is sent only to refresh/logout), and `sa_csrf` (Path `/`,
  readable by JS, rotated at sign-in). The browser calls the API at `/api/v1/*` on the
  web origin, and the web's `proxy.ts` forwards those requests to `API_INTERNAL_URL`
  (read at runtime, not baked in at build), so everything is same-origin (no CORS, no
  tokens in JS). That proxy is one hop for the API's `TRUST_PROXY_HOPS` (client IPs for
  rate limits and audit entries). Cookies are `SameSite=Lax`; mutating requests that
  carry an auth cookie must send `X-CSRF-Token` equal to the CSRF cookie (double submit,
  checked before authentication). Server components forward the cookie to the API on the
  internal network.
- **Web side** (Phase 4): `proxy.ts` sends admin page requests without the `sa_csrf`
  cookie to `/{locale}/admin/login?next=…` (an optimistic hint only; the API enforces
  every permission, and `next` is accepted only for same-locale admin paths). The RTK
  Query base query sends the CSRF header, and on a 401 makes **one** shared refresh call
  for all requests that failed together (rotation is single-use), retries them, and
  signs the browser out if the refresh fails.
- Email links (staff invite, password resets, email confirmation) carry the token in the URL **fragment**
  (`/{locale}/admin/accept-invite#token=…`), so it never reaches server logs or Referer
  headers.
- In production `/api/docs` and `/api/docs-json` are served only to a signed-in
  SUPER_ADMIN.

- **Guest cart cookie** (Phase 10): `sa_cart`, httpOnly, `SameSite=Lax`, Path `/api`. It is no
  session, so requests with only this cookie need no CSRF token. Cart routes are open to
  guests, but refuse an expired customer token with 401 (`@CustomerOrGuest({ expired:
  'refuse' })`), so that the web refreshes instead of showing a guest's cart. Checkout and
  order routes work the same way.
- **Order access cookie** (Phase 11): `sa_orders`, httpOnly, `SameSite=Lax` (it must be there
  when the payment page sends the customer back), Path `/api`. A signed list of at most 10
  order ids, 30 days each. It opens the orders this browser placed without an account; for
  anyone else an order is a 404.
- **Phone proof** (Phase 11): entering the checkout code returns a `phoneVerificationToken`, an
  HMAC over the number and its end (30 minutes), kept in the page's memory and sent with the
  quote and the order. Nothing is stored on the server.

Built in Phase 3 for staff (`core/auth`, `modules/auth`) and in Phase 9 for customers.

**Customers** (Phase 9):

- One browser can hold a staff and a customer session at once. Customer cookies:
  `sa_customer_access` (Path `/api`), `sa_customer_refresh` (Path `/api/v1/auth/customer`)
  and `sa_customer_csrf` (readable). `X-CSRF-Token` may match either CSRF cookie; the web
  sends the one of the endpoint's audience. The session ends 30 days after sign-in.
- Every customer request checks that the session still exists and the account is `ACTIVE`.
- **Codes** (`OtpService`, Redis): 6 digits, 5 minutes, 5 wrong tries, stored as an HMAC and
  bound to one purpose (`login`, `password-reset`, `phone-change`), account and number. A
  new code replaces the old one.
- **Limits** (`ContactLimiter`, Redis): one message a minute and 5 an hour per phone number
  or address, 20 an hour per IP, counted before the account is looked up. Refusals are 429
  `OTP_RATE_LIMITED` with the seconds to wait in `details` (`retryAfterSeconds`).
- **No account discovery**: registering, asking for a code and asking for a reset answer 202
  whatever is known. Registering an address that has an account sends `ACCOUNT_EXISTS`
  instead of a link. `IDENTIFIER_IN_USE` appears only after proving the phone or address.
- **Unverified addresses prove nothing**: a registration is a stub until its link is opened.
  Registering again replaces it, and whoever proves the address first gets it. Opening the
  link also takes the account's session or password, so nobody ends up confirming an account
  that somebody else prepared with their address.
- Password sign-in locks for 15 minutes after 5 failures in a row; codes still work.

## 6. Configuration and settings

- **Secrets and integration credentials**: environment variables only, validated at boot
  with a schema (`@nestjs/config` + zod/Joi). One `.env.example` per app. Separate
  sandbox/UAT and production values per provider.
- **Store settings**: one row in `store_settings` (singleton, enforced by
  `CHECK (id = 1)`), cached in Redis, invalidated on save. Contains brand, theme tokens,
  currency, contact info, COD rules, timers, analytics IDs, etc. Rebranding = new
  deployment + different settings + seed data. **No tenant/store IDs anywhere.**
- Feature toggles that depend on credentials (e.g. WhatsApp fallback) are automatically
  disabled if the env vars are missing, and the admin settings page shows them as
  "not configured".

## 7. Caching and rendering

| Data | Cache | Invalidation |
|---|---|---|
| Store settings | Redis `settings:v{n}` | On save |
| Category tree, attribute/filter definitions | Redis + web `categories` tag | On catalog admin change |
| Product detail (published) | Redis 10 min + web `products` tag | On product/variant/price change, and when a variant sells out or is back |
| Listing pages and facet counts | Redis 5 min keyed by normalized filter query; plain category pages also on the web | Same |
| Stock shown on PDP | In stock or sold out only, never a number | Stock is always rechecked at add-to-cart and checkout |

**Catalog cache version**: every catalog key in Redis contains `catalog:version`, a random
value that any catalog change replaces, so everything older is out of use at once. A
request reads the version once (`CatalogCacheService.open()`) and keeps it to the end;
data read before a change can therefore never be stored under the newer version.

Rendering:

- Product and category pages: rendered per request from **cached API data**. The root
  layout reads the theme cookie (docs/10 §5), so the HTML itself can't be static; what
  ISR would save, the API calls, is cached by the web server with the tags `categories`
  and `products` (`WebCacheTag` in `packages/shared`) for at most 10 minutes. Searches and
  filtered lists are not cached on the web: they have endless combinations.
- After a change the API queues a `revalidate` job (retried when it fails); the worker
  calls `POST /api/revalidate` on **every** web instance (`WEB_REVALIDATE_URLS`), which
  expires the tags at once.
- `INTERNAL_API_SECRET` is shared by the API and web servers (`x-internal-key` header). It
  authenticates that call, and exempts the web server's reads from the per-IP rate limit,
  which would otherwise count all visitors as one client. Without it both servers still
  work, but the limit applies and cached pages expire only by time.
- Store settings for rendering (brand, theme, contact) are fetched by the root layout with
  the `settings` tag and a 10-minute revalidate, falling back to the seeded defaults if
  the API is unreachable. After staff save the brand or theme, the admin calls the web
  route `POST /api/revalidate/settings` (staff session with `settings.store`, CSRF
  header), which expires the tag on that instance before the page reloads; the
  `revalidate` job reaches the others.
- Public tracking page `/[locale]/track/[token]`: **dynamic SSR**, `no-store`, `noindex`,
  `no-referrer` (the address is the key).
- Cart, checkout, account: SSR shell + client components.
- Admin: client-heavy, rendered dynamically, never cached, no analytics scripts.

## 8. Search

**Recommendation: PostgreSQL full-text search + trigram, not a search engine** (yet).

- At ~5,000 variants (≈1–2k products) Postgres answers in milliseconds; a separate
  engine (Meilisearch/OpenSearch) adds infrastructure, sync jobs and failure modes.
- English: `tsvector` with the `english` config over name, category names and SKUs,
  short description and attribute values, and text specs (weighted A–D).
- Urdu: Postgres has no Urdu stemmer, so use the `simple` config (normalizes case,
  no stemming) plus `pg_trgm` similarity for partial/misspelled matches. Before indexing,
  normalize Urdu text (unify Arabic/Urdu variants of ی/ي and ک/ك and ہ/ه, strip diacritics).
- Both vectors, and a plain `search_text` with a trigram index, are columns on `products`.
  They need other tables, so they can't be generated columns: the SQL function
  `refresh_product_search(ids)` fills them in the transaction of each catalog change. The
  same `search_normalize()` treats stored and searched text.
- A search first asks full-text search in both languages: every word must match, the last
  one also as a beginning. Only when nothing is found, each word may be misspelled
  (trigram similarity per word).
- Facets come from one SQL statement: for every variant, the filters it fails. Results are
  variants that fail none; an attribute's counts ignore its own filter. All filters must
  hold for **one and the same variant** (navy *and* M, not a navy S and a red M).
- Sorting: newest (`published_at`), price low/high (denormalized `min_price`), and
  best-selling (denormalized `units_sold_30d`, refreshed nightly) once orders exist.
- Revisit if the catalog grows past ~50k variants or fuzzy/typo tolerance becomes a
  priority (Meilisearch is the likely upgrade; the search module is behind a
  `SearchService` interface so it can be swapped).

## 9. Timezone rules

- DB columns are `timestamptz`; the server, DB session and Node process run in UTC.
- All business calculations use `Asia/Karachi` through helpers in `packages/shared`
  (`startOfBusinessDay`, `toKarachi`, `businessDateRange`), never `new Date()` math.
- Reports group with `date_trunc('day', created_at AT TIME ZONE 'Asia/Karachi')`.
- BullMQ repeatable jobs specify `tz: 'Asia/Karachi'`.
- Coupon `starts_at`/`ends_at` are entered in Karachi time in admin and stored as UTC.
- Pakistan currently has no daylight saving time, but code uses the IANA zone (not a
  fixed +05:00) so a future change is handled.

## 10. Security baseline

- Helmet headers, strict CSP on storefront (allowlisting GA4/Meta when configured), none
  of those on admin.
- All admin and account routes require auth; permission guard on every admin endpoint
  (see [04-permissions.md](04-permissions.md)). Hiding UI is never the only control.
- Card data never touches our servers: hosted payment page or gateway-hosted fields only.
- PII minimization: public tracking page shows masked data only; logs and Sentry are
  scrubbed (phone, email, address, tokens, OTP, passwords).
- File uploads: magic-byte type check, size/dimension limits, private bucket for return
  photos and labels; signed URLs for private objects.
- Dependency scanning (`pnpm audit` / Dependabot) in CI.

## 11. Observability and operations

- `GET /health/live` (process up) and `GET /health/ready` (DB, Redis, S3 reachable;
  queue backlog thresholds) for both api and worker; web has `/api/health`.
- Structured logs with request ID, user ID (not PII), route, latency.
- Queue metrics (waiting/failed counts) exposed on the admin system page and alerting via
  Sentry when a queue's failed count rises.
- Nightly jobs: inventory ledger reconciliation (stock = sum of movements), COD
  reconciliation summary, best-seller refresh, audit-log partition creation.

## 12. Deployment (proposal)

| Component | Proposal |
|---|---|
| Containers | Dockerfiles for `api` (used for both api and worker commands) and `web` (Next.js standalone output) |
| Hosting (recommended start) | One or two Linux VMs (e.g. AWS EC2/Lightsail or DigitalOcean) running Docker Compose with Caddy/Traefik for TLS, **or** a managed container service if you prefer (ECS Fargate / DO App Platform). |
| Database | Managed PostgreSQL (AWS RDS / DO Managed PG) with daily automated backups + PITR |
| Redis | Managed Redis (ElastiCache / DO Managed Redis) with persistence (AOF) because carts and reservations live there |
| Object storage | S3 / Cloudflare R2 / DO Spaces behind a CDN (Cloudflare) |
| Region | Closest to Pakistan with managed services: AWS `me-central-1` (UAE) or `ap-south-1` (Mumbai). **Decided: `me-central-1` (UAE)**; no data-residency requirement. |
| CI/CD | GitHub Actions: lint → type-check → unit tests → build → migration check (apply all migrations to an empty DB and to the previous release's schema) → API e2e → Playwright e2e → build/push images → deploy |
| Backups | Managed daily snapshots + nightly `pg_dump` to a separate bucket/account (30-day retention). **Monthly automated restore test** into a throwaway DB with a smoke query. |

At ~500 orders/day this fits comfortably on 2 vCPU / 4 GB for api+worker, 2 vCPU / 2–4 GB
for web, and a small managed DB. Scale out by running more worker replicas first.
