# 05 · API modules and endpoints

Base: `/api/v1`. Conventions (envelope, errors, pagination, idempotency, versioning) are in
[01 §4](01-architecture.md#4-api-conventions). Every endpoint is documented in Swagger with
DTOs, auth scheme and error responses.

Auth column: **public**, **guest/cust** (guest cookie or customer token), **cust**
(customer token), **staff:`perm`** (staff token + permission), **SA** (SUPER_ADMIN),
**sig** (verified webhook signature).

## NestJS modules

| Module | Responsibility |
|---|---|
| `core` | Config, DB, Redis, logging, request context (cls), Sentry, exception filter, response interceptor, idempotency, rate limiting |
| `audit` | Subscriber + interceptor, audit query/export |
| `settings` | Store settings, theme tokens, templates |
| `auth` | Customer + staff login, OTP, tokens, password reset, email verification |
| `staff` | Staff users, roles, permissions |
| `customers` | Profiles, addresses, account deletion |
| `catalog` | Categories, attributes, products, variants, specs, publish rules |
| `media` | Uploads, image records, processing jobs, signed URLs |
| `inventory` | Movements, adjustments, low stock, ledger check |
| `search` | `SearchService`: finds product and category ids for a text, keeps the index |
| `storefront` | Public catalog reads: categories, listings with facets, products, suggestions, sitemap; their cache |
| `web-cache` | Tells the web servers which cached data is out of date (`revalidate` queue) |
| `cart` | Guest (Redis) + customer carts, merge on sign-in |
| `pricing` | Totals engine and coupon rules (pure functions), `PricingService.quote()` |
| `coupons` | Coupon CRUD, redemptions |
| `shipping` | Zones and the fee of a city |
| `geography` | Cities: public list, admin CRUD |
| `checkout` | Quote, phone OTP (all orders), place order, reservations |
| `orders` | Order queries, confirmation, editing, cancellation, status machine, timeline |
| `payments` | `PaymentProvider` strategy, attempts, webhooks, verify job, refunds via gateway |
| `cod` | COD status, settlements, reconciliation, risk profiles |
| `fulfillment` | Tasks, queues, claims, issues, manifests |
| `couriers` | `CourierProvider` strategy, coverage sync, booking, labels, tracking, status mapping |
| `shipments` | Shipment machine, delivery attempts, re-delivery, RTO |
| `returns` | Return requests, inspection, exchanges |
| `refunds` | Refund records, manual and gateway refunds |
| `messaging` | `MessagingProvider` (SMS/WhatsApp), templates rendering, logs, callbacks |
| `email` | `EmailProvider`, templates, logs |
| `documents` | Invoice, packing slip, manifest PDFs (en/ur) |
| `content` | Pages, banners |
| `analytics` | Server-side purchase events (optional CAPI / Measurement Protocol) |
| `imports` | CSV import/export jobs |
| `dashboard` | KPIs, stuck orders, reports |
| `health` | Liveness/readiness |

## Storefront — public (`/store`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/store/settings` | public | Public subset: brand, theme tokens, contact, currency, COD enabled, analytics IDs |
| GET | `/store/categories` | public | Visible ones as a flat list, parents before children |
| GET | `/store/categories/:slug` | public | With ancestors and direct subcategories |
| GET | `/store/products` | public | `category`, `q`, `filters[attrCode]=val1,val2`, `priceMin`/`priceMax` (paisa), `inStock`, `featured`, `sort` (`relevance` with `q`, `newest`, `price_asc`, `price_desc`; `best_selling` once orders exist), `page`, `pageSize`. Returns items + **facets** with counts |
| GET | `/store/products/:slug` | public | Product, variants (price, availability flag, images), specs, variant matrix |
| GET | `/store/search/suggest` | public | Autocomplete (en/ur): categories and products |
| GET | `/store/sitemap` | public | Slugs and change dates of every public page |
| GET | `/store/banners` | public | By placement, active window |
| GET | `/store/pages/:slug` | public | Content page |
| GET | `/store/cities` | public | Active cities for address forms |
| GET | `/store/cart` | guest/cust | Cart with live prices, stock warnings, coupon and totals. Every cart route answers with the whole cart |
| POST | `/store/cart/items` | guest/cust | Add `{variantId, quantity}`. 409 `INSUFFICIENT_STOCK`, `QUANTITY_LIMIT_REACHED`, `CART_FULL` |
| PATCH | `/store/cart/items/:variantId` | guest/cust | Change qty |
| DELETE | `/store/cart/items/:variantId` | guest/cust | |
| PUT | `/store/cart/coupon` / DELETE | guest/cust | Apply (`{code}`) or remove the coupon (validated, not final; stricter rate limit). 404 or 409 with a `COUPON_*` code |
| POST | `/store/checkout/quote` | guest/cust | `{cityId?, paymentMethod?, phone?, phoneVerificationToken?}` → lines with problems, coupon, totals, `paymentMethods[{method, available, problem, fee}]`, `phoneVerified`, `canPlaceOrder` |
| POST | `/store/checkout/otp` | guest/cust | `{phone, locale}` → 202. ONLINE and COD (rate-limited per phone+IP) |
| POST | `/store/checkout/otp/verify` | guest/cust | `{phone, code}` → `{phoneVerificationToken, expiresAt}` |
| POST | `/store/checkout/orders` | guest/cust | Place order. `Idempotency-Key` required, `phoneVerificationToken` unless it is the signed-in customer's verified number. 201 `{order, payment}`; `payment.redirectUrl` for ONLINE, else null. Errors below |
| GET | `/store/orders/:orderNumber` | owner | Post-checkout order page. Owner = the signed-in customer or the `sa_orders` cookie; others get 404 |
| POST | `/store/orders/:orderNumber/payments` | owner | Retry online payment (within the window) → `{redirectUrl}`. 503 `PAYMENT_PROVIDER_FAILED` |
| POST | `/store/orders/:orderNumber/payments/verify` | owner | Asks the gateway (at most once per 3 s) and answers with the order. The return page polls it; query params are never trusted |
| POST | `/store/orders/:orderNumber/switch-to-cod` | owner | No new OTP (phone verified at checkout); COD rules re-checked |
| POST | `/store/orders/:orderNumber/cancel` | owner | `{reason, note}`. Only PENDING_PAYMENT / PENDING_CONFIRMATION |
| GET | `/store/track/:token` | public | Tracking view: masked name and phone, city, products, timeline; no address or prices beyond the cash due |
| POST | `/store/track/lookup` | public | `{orderNumber, phone}` → `{token}`. 5 per minute and IP; 20 wrong tries per order number and day (429 `RATE_LIMITED`) |
| POST | `/store/guest-returns/otp` + `/verify` | public | Order number + phone OTP → short-lived return session |

**Built in Phase 11**: everything above from `/store/checkout` to `/store/track`. Errors when
placing an order: 403 `PHONE_NOT_VERIFIED`; 409 `CART_EMPTY`, `CART_NOT_ORDERABLE`,
`TOTAL_CHANGED` (`expectedTotal` is what the customer saw), `COD_NOT_AVAILABLE` (the reason, a
`CodProblem`, in `details`), `COUPON_*`; 503 `PAYMENT_PROVIDER_FAILED`. The quote says that a
number is blocked or has used up a coupon only after the number was proved.

## Customer auth and account (`/auth`, `/account`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/customer/register/email` | public | Name, email, password, language → 202 always; emails a 24-hour link (or "you already have an account") |
| POST | `/auth/customer/verify-email` | public or cust | Token from the link, with the account's session or its password (400 `PASSWORD_REQUIRED`). Signs in when the password was given |
| POST | `/auth/customer/login` | public | Email or phone + password. 423 `ACCOUNT_LOCKED` after 5 failures; 403 `EMAIL_NOT_VERIFIED` after the right password, with a new link sent |
| POST | `/auth/customer/otp/request` | public | 202; texts a code for signing in or up. 429 `OTP_RATE_LIMITED`, 503 without an SMS provider |
| POST | `/auth/customer/otp/verify` | public | Phone + code → cookies + profile; creates the account if new (`isNew`) |
| POST | `/auth/customer/refresh` | refresh cookie | Rotation; reuse detection |
| POST | `/auth/customer/logout` | refresh or access cookie | Ends this session only, clears cookies |
| POST | `/auth/customer/password/forgot` | public | `{email}` → link, or `{phone}` → code; 202 always |
| POST | `/auth/customer/password/reset` | public | 204; link token + new password; ends every session |
| POST | `/auth/customer/password/reset-with-code` | public | 204; phone + code + new password; ends every session |
| GET/PATCH | `/account/profile` | cust | Name, preferred language |
| POST | `/account/email` | cust | 202; emails a link to the new address, which changes when the link is opened |
| POST | `/account/phone`, `/account/phone/verify` | cust | Code to the new number, then the change. 409 `IDENTIFIER_IN_USE` |
| POST | `/account/password` | cust | Set or change (current password when there is one); ends other sessions |
| GET/POST | `/account/addresses`; PUT/DELETE `/account/addresses/:id` | cust | At most 20 (409 `ADDRESS_LIMIT_REACHED`); someone else's address is a 404 |
| GET | `/account/orders`, `/account/orders/:orderNumber` | cust | History (paged), detail, timeline |
| GET | `/account/orders/:orderNumber/invoice` | cust | PDF (en/ur) |
| POST | `/account/returns` | cust | Create return request (items, reasons, resolution, method) |
| POST | `/account/returns/:id/attachments` | cust | Photo upload (private) |
| GET | `/account/returns`, `/account/returns/:id` | cust | |
| POST | `/account/returns/:id/cancel` | cust | Before pickup |
| PUT | `/account/returns/:id/payee` | cust | COD refund payee details |
| DELETE | `/account` | cust | Account deletion (re-auth required) |

## Staff auth (`/auth/staff`)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/staff/login` | public | Email + password → access, refresh and CSRF cookies + profile. Lockout (423 `ACCOUNT_LOCKED`); one generic 401 `INVALID_CREDENTIALS` for every other failure; audited (`auth.login`, `auth.login_failed` with a reason, `auth.locked`) |
| POST | `/auth/staff/refresh` | refresh cookie | Rotates the refresh token; a replayed token ends the session (`auth.refresh_reuse`) |
| POST | `/auth/staff/logout` | refresh or access cookie | Ends this session only, clears cookies (`auth.logout`) |
| GET | `/auth/staff/me` | staff | Profile + effective permissions (allowed while a password change is pending) |
| POST | `/auth/staff/password/change` | staff | Current + new password; ends other sessions, re-issues this one; clears `password_change_required` |
| POST | `/auth/staff/password/forgot` | public | 202 whatever the email (no account discovery); emails a 60-minute link |
| POST | `/auth/staff/password/reset` | public | 204; token from the link fragment; ends every session |
| POST | `/auth/staff/accept-invite` | public | 204; sets the password, `INVITED → ACTIVE` |

Sign-in, forgot, reset and accept-invite share the `auth` rate limit
(`AUTH_THROTTLE_LIMIT` per `AUTH_THROTTLE_TTL_SECONDS` per IP, 429 `RATE_LIMITED`).

## Admin (`/admin`)

### Dashboard, reports, system
| Method | Path | Auth |
|---|---|---|
| GET | `/admin/dashboard` (orders by status, revenue today/7d/30d in Karachi time, low stock, stuck orders, failed deliveries, pending returns) | staff:`dashboard.view` |
| GET | `/admin/reports/sales`, `/reports/cod`, `/reports/returns` (+ `?format=csv`) | staff:`reports.view` |
| GET | `/admin/system/queues`, POST `/admin/system/queues/:queue/jobs/:id/retry` | SA |

### Staff, roles, audit, settings
| Method | Path | Auth |
|---|---|---|
| GET/POST | `/admin/staff` (list: `search`, `status`, `roleId`, `page`, `pageSize`; create = invite, emails a 72-hour link) | SA (`staff.manage`) |
| GET/PATCH | `/admin/staff/:id` (profile, roles; `version` required) | SA (`staff.manage`) |
| POST | `/admin/staff/:id/deactivate` / `reactivate` / `reset-password` (202: invite again, or reset link) | SA (`staff.manage`) |
| GET/POST | `/admin/roles`, GET/PATCH/DELETE `/admin/roles/:id` (`version` required; DELETE takes `?version=`) | SA (`roles.manage`) |
| GET | `/admin/permissions` (catalogue with group and `superAdminOnly`) | SA (`roles.manage` or `staff.manage`) |
| GET | `/admin/audit-logs` (filters: `actorType`, `actorId`, `entityType`, `entityId`, `action`, `from`, `to`; `cursor`, `limit` ≤ 200) | SA (`audit.view`) |
| GET | `/admin/audit-logs/:id` (before, after, diff, metadata; redacted) | SA (`audit.view`) |
| GET | `/admin/audit-logs/export` (same filters; CSV stream, ≤ 100,000 rows else 400 `EXPORT_TOO_LARGE`; audited `audit.export`) | SA (`audit.export`) |
| GET | `/admin/settings` (only the fields the caller may edit, plus `operationalFields` and `canEditStore`) | staff:`shipping.manage` / `cod.rules` / `settings.store` |
| PATCH | `/admin/settings/operational` (per-field permission, see [04](04-permissions.md#built-in-phase-3)) | staff:`cod.rules` / `shipping.manage` |
| PATCH | `/admin/settings/store` (brand, theme, analytics, order number, timers) | SA (`settings.store`) |
| GET | `/admin/message-templates`, `/admin/message-templates/:id` | SA (`templates.manage`) |
| PUT | `/admin/message-templates/:id` (409 `TEMPLATE_REQUIRED` when switching off a sign-in message) | SA (`templates.manage`) |
| POST | `/admin/message-templates/:id/preview` (unsaved text with example values, SMS size, email HTML) | SA (`templates.manage`) |
| GET | `/admin/integrations/status` | SA |

**Built in Phase 3.** Staff and role errors: `SELF_ACTION_FORBIDDEN` (403),
`LAST_SUPER_ADMIN` (409), `ROLE_NOT_EDITABLE` (409: SUPER_ADMIN, or deleting a system
role), `ROLE_IN_USE` (409), `PERMISSION_NOT_GRANTABLE` (400), `VERSION_CONFLICT` (409),
`CONFLICT` (409: duplicate email or role code). The audit list uses keyset pagination on
`(created_at, id)`: `meta.nextCursor` is opaque and `null` on the last page. The CSV
export prints `created_at` in UTC and Asia/Karachi and prefixes cells starting with
`= + - @` so spreadsheets don't run them.

### Catalog
| Method | Path | Auth |
|---|---|---|
| CRUD | `/admin/categories` (+ PATCH `/:id/move`, `/reorder`) | `catalog.manage` (GET: `catalog.view`) |
| GET/PUT | `/admin/categories/:id/attributes` (assign with role VARIANT/SPEC, required, filterable) | `catalog.manage` |
| POST | `/admin/categories/:id/publish`, `/unpublish` | `catalog.manage` |
| CRUD | `/admin/attributes`, `/admin/attributes/:id/values` (+ PATCH `values/reorder`) | `catalog.manage` (GET: `catalog.view`) |
| GET | `/admin/products` (filters: status, category, `missingUrdu`, stock, q) | `catalog.view` |
| POST/GET/PATCH/DELETE | `/admin/products`, `/admin/products/:id` | `catalog.manage` |
| PUT | `/admin/products/:id/specifications` | `catalog.manage` |
| PUT | `/admin/products/:id/axes` (variant attributes used) | `catalog.manage` |
| POST | `/admin/products/:id/variants/preview` (selected values → combinations; saves nothing) | `catalog.manage` |
| POST | `/admin/products/:id/variants/generate` (create the wanted combinations, all or none) | `catalog.manage` (+ `inventory.adjust` for opening stock) |
| PATCH/DELETE | `/admin/products/:id/variants/:variantId` / POST `variants/bulk` (price, compare-at, weight, low-stock level, status) | `catalog.manage` |
| PUT | `/admin/products/:id/images`, `/admin/products/:id/variants/:variantId/images` (`sameValueId`: also for every variant with that value) | `catalog.manage` |
| POST | `/admin/products/:id/publish` / `unpublish` / `archive` / `restore` (publish validates Urdu + required specs + ≥1 active variant with price) | `catalog.manage` |
| POST | `/admin/uploads/images` (multipart; returns image record, processing async) | by purpose: `catalog.manage` (`CATALOG`, `CATEGORY`), `content.manage` (`BANNER`), `settings.store` (`BRAND`) |
| GET | `/admin/images/:id` (status, renditions) | staff |
| PATCH | `/admin/images/:id` (`altEn`, `altUr`) | as for uploading that purpose |
| POST | `/admin/imports/products` (upload CSV) → GET `/admin/imports/:id` (preview with per-row errors) → POST `/admin/imports/:id/apply` | `catalog.import_export` |
| GET | `/admin/exports/products` (CSV) | `catalog.import_export` |

**Built in Phase 6**: image upload and `GET /admin/images/:id`. The upload answers 201 with
status `PENDING`; poll the image until `READY` or `FAILED`. There is no delete endpoint:
an image goes when the record using it drops it, or after 24 hours if nothing uses it.
Errors: `IMAGE_TYPE_UNSUPPORTED` and `IMAGE_DIMENSIONS_INVALID` (400),
`PAYLOAD_TOO_LARGE` (413), `NOT_CONFIGURED` (503, no storage credentials).

**Built in Phase 5**: categories and attributes. Lists are not paginated: the category list
is the whole tree in display order (parents before children). Writes send the `version`
they loaded. Errors: `URDU_REQUIRED` (400, missing fields in `details`),
`CATEGORY_HAS_CHILDREN`, `CATEGORY_MOVE_INVALID` (into itself, or too deep),
`ATTRIBUTE_IN_USE`, `ATTRIBUTE_ROLE_CONFLICT` (all 409), and `CONFLICT` with
`rules: ["unique"]` for a taken slug or code.

**Built in Phase 8**: the `/store` catalog reads above. A category offers the attributes
assigned to it and its ancestors as filters; a search or the whole store offers those
filterable in any category, as far as the products found have them. Unknown attributes and values in
`filters` are ignored, so old links keep working; RANGE attributes take `50-100`, `50-` or
`-100`. Stock is only ever `inStock: true/false`. Answers carry `Cache-Control: public,
max-age=30`.

**Built in Phase 7**: products, variants and alt texts. Every product change answers with
the whole product, including `issues` (what is left before publishing). Errors, all 409
unless noted: `PRODUCT_NOT_READY` (400, one entry in `details` per issue),
`PRODUCT_PUBLISHED` (delete), `PRODUCT_HAS_VARIANTS` (axes or category change),
`VARIANT_HAS_STOCK` (delete), `CATEGORY_HAS_PRODUCTS`, `ATTRIBUTE_IN_USE`, and `CONFLICT`
with `rules: ["unique"]` for a taken slug, SKU, barcode or combination.

### Inventory
| Method | Path | Auth |
|---|---|---|
| GET | `/admin/inventory` (variants with stock, level, `committed` and `onHand`; filters `search`, `level`) | `inventory.view` |
| GET | `/admin/inventory/:variantId/movements` (newest first, `cursor`) | `inventory.view` |
| POST | `/admin/inventory/adjustments` (`{variantId, delta, type, reason}`, `Idempotency-Key` required) | `inventory.adjust` |

**Built in Phase 7.** Error: `INSUFFICIENT_STOCK` (409). Adjustments are audited as
`inventory.adjust`.

### Orders
| Method | Path | Auth |
|---|---|---|
| POST | `/admin/orders/search` (body: statuses, payment status, method, courier, city, `from`/`to` business days, flagged, q = order number, mobile, name or email; a POST so phone numbers stay out of addresses and logs) | `orders.view` |
| GET | `/admin/orders/queue-counts` (to confirm, of those flagged, on hold, awaiting payment, bookings that failed) | `orders.view` |
| GET | `/admin/orders/:id` (full detail) and `/admin/orders/:id/timeline` | `orders.view` |
| GET | `/admin/orders/:id/courier-options` (serviceability per courier for the ship city) | `orders.confirm` |
| POST | `/admin/orders/:id/confirm` (`{courierId, note}`) | `orders.confirm` (+ `confirm_flagged` if flagged) |
| PATCH | `/admin/orders/:id` (edit; `version` required; returns balance action needed) | `orders.edit` (+ `edit_discount`) |
| POST | `/admin/orders/:id/edit-preview` (dry-run recalculation) | `orders.edit` |
| POST | `/admin/orders/:id/cancel` (`{reasonCode, note}`) | `orders.cancel` |
| POST | `/admin/orders/:id/hold` / `release-hold` | `orders.hold` |
| POST | `/admin/orders/:id/issues/:issueId/resolve` | `orders.hold` |
| POST | `/admin/orders/:id/notes` (internal notes, call log) | `orders.view` |
| POST | `/admin/orders/:id/resend-tracking` | `orders.edit` |
| GET | `/admin/orders/:id/documents/invoice`, `/packing-slip` (PDF, `?lang=en|ur`) | `orders.view` / `fulfillment.pack` |

**Built in Phases 12 and 13**: everything above.
Every change sends the `version` the screen loaded (409 `VERSION_CONFLICT`) and answers with the
whole order. Errors: `ORDER_NOT_EDITABLE` and `ORDER_EDIT_REATTEMPT_ONLY` (the rule table of
docs/11 §6), `NO_CHANGES` (400), `DISCOUNT_DECISION_REQUIRED`, `BALANCE_DECISION_REQUIRED`,
`COURIER_NOT_SERVICEABLE`, `COURIER_UNAVAILABLE`, `COD_NOT_AVAILABLE` (a blocked phone),
`INSUFFICIENT_STOCK`, `INVALID_STATUS_TRANSITION` (409); 403 for a flagged order without
`orders.confirm_flagged`, a staff discount without `orders.edit_discount`. The preview takes the
same body as the edit without `version` and `reason`, writes nothing, and names the decisions
still needed. Resending the tracking link: at most once a minute per order (429 `RATE_LIMITED`).

### Fulfillment
| Method | Path | Auth |
|---|---|---|
| GET | `/admin/fulfillment/queues/:stage` (`pick`, `verify`, `pack`; waiting + mine) | `fulfillment.{stage}` |
| POST | `/admin/fulfillment/tasks/:id/claim` / `release` | `fulfillment.{stage}` |
| POST | `/admin/fulfillment/tasks/:id/assign` (`{staffUserId}`) | `orders.assign_tasks` |
| GET | `/admin/fulfillment/tasks/:id` (items checklist, no customer PII for PICK/VERIFY) | `fulfillment.{stage}` / `orders.assign_tasks` |
| GET | `/admin/fulfillment/tasks/:id/assignees` (who may take it) | `orders.assign_tasks` |
| PATCH | `/admin/fulfillment/tasks/:id/items/:itemId` (`quantityChecked`, `scannedValue`) | `fulfillment.pick` / `verify` |
| POST | `/admin/fulfillment/tasks/:id/items/:itemId/issue` (`{type, quantity, note}`) | `fulfillment.pick` |
| POST | `/admin/fulfillment/tasks/:id/complete` (PICK → PICKED; VERIFY → VERIFIED) | `fulfillment.pick` / `verify` |
| POST | `/admin/fulfillment/tasks/:id/mismatch` (`{items: [{itemId, reason, note}], note}`) | `fulfillment.verify` |
| POST | `/admin/fulfillment/tasks/:id/packages` (package details → booking job) | `fulfillment.pack` |
| GET | `/admin/fulfillment/tasks/:id/booking` (poll the booking; `ready` once the label is there) | `fulfillment.pack` |
| POST | `/admin/fulfillment/tasks/:id/ready` (READY_FOR_COURIER) | `fulfillment.pack` |
| GET/POST | `/admin/manifests` (create per courier) | `fulfillment.handover` |
| POST | `/admin/manifests/:id/items` (`{trackingNumber}` scan or `{shipmentIds}`) / DELETE item | `fulfillment.handover` |
| POST | `/admin/manifests/:id/handover` (`{riderName, riderPhone}`) → HANDED_TO_COURIER | `fulfillment.handover` |
| GET | `/admin/manifests/:id/pdf` | `fulfillment.handover` |
| GET | `/admin/orders/:id/fulfillment` (tasks, issues and shipments of an order) | `orders.view` |

**Built in Phase 13**: everything except manifests (Phase 14). A stage's own permission is checked
against the task, so a PICKER gets 403 for a PACK task. Errors (409): `ALREADY_CLAIMED`,
`SOD_PICKER_CANNOT_VERIFY`, `STAFF_NOT_ELIGIBLE`, `TASK_NOT_YOURS`, `TASK_NOT_OPEN`,
`TASK_INCOMPLETE`, `SCAN_MISMATCH`, `FULFILLMENT_ISSUE_OPEN`, `BOOKING_EXISTS`,
`BOOKING_REQUIRED` (ready without a booking and label), `BOOKING_IN_PROGRESS` (editing or
cancelling while the courier is being asked), `COURIER_REQUEST_FAILED` (the courier refused a
change or cancellation, or could not be reached; nothing changed) and `DOCUMENT_NOT_AVAILABLE`
(no papers before confirmation or after cancellation). Resolving an issue needs `orders.hold`,
and `orders.edit` or `orders.cancel` as well for a decision that edits or cancels the order.
Cancelling an order takes `force: true` with a note when the courier refuses to cancel.
Documents are made by the worker while the request waits (503 after 25 seconds); the same
content is made once.

### Shipments and couriers
| Method | Path | Auth |
|---|---|---|
| GET | `/admin/shipments` (filters incl. `bookingFailed`, `deliveryFailed`) | `shipments.view` |
| GET | `/admin/shipments/:id` (events, attempts, label) | `shipments.view` |
| GET | `/admin/shipments/:id/label` (the courier's file) | `shipments.view` |
| POST | `/admin/shipments/:id/retry-booking` (`{courierId?}`) | `shipments.manage` |
| POST | `/admin/shipments/:id/cancel` (`{note}`; the order goes back to its packer) | `shipments.manage` |
| POST | `/admin/shipments/:id/refresh-tracking` | `shipments.view` |
| POST | `/admin/shipments/:id/delivery-decision` (`{decision: REATTEMPT|RTO, address?, phone?, note}`) | `shipments.delivery_decisions` |
| POST | `/admin/orders/:id/redispatch` (after RETURNED) | `shipments.delivery_decisions` |
| GET | `/admin/couriers` / PATCH `/admin/couriers/:id` | view: `shipments.view`; edit: SA |
| GET | `/admin/couriers/:id/coverage` (filter by city, override state) | `couriers.coverage` |
| PUT | `/admin/couriers/:id/coverage/:cityId` (`{override: ALLOW|BLOCK|null, reason}`) | `couriers.coverage` |
| POST | `/admin/couriers/:id/coverage/sync` | `couriers.coverage` |
| GET/PUT | `/admin/couriers/:id/status-mappings`, GET `/admin/couriers/unmapped-statuses` | SA |

**Built in Phase 12**: `GET /admin/couriers` (with `available`, `configured` and the provider's
`capabilities`; also for `orders.confirm`) and the three coverage routes (filters: `search`,
`override` = `ALLOW`, `BLOCK` or `NONE`, `served`). An override needs a reason; the sync answers
202 and runs in the worker, 409 `COURIER_UNAVAILABLE` for a courier without credentials.
Activation and mappings (SA) come with the courier phases. **Phase 13** added the shipments list
(filters `status`, `courierId`, `bookingFailed`), detail, label, retry and cancel.

### Shipping, coupons, content, customers, risk
| Method | Path | Auth |
|---|---|---|
| CRUD | `/admin/shipping/zones` (`cityIds` = every city of the zone), `/admin/cities` (filters: search, province, `zoneId` or `none`) | `shipping.manage` |
| CRUD | `/admin/coupons` (filters: search, state); GET `/admin/coupons/:id/redemptions` | `coupons.manage` |
| CRUD | `/admin/pages`, `/admin/banners` (+ publish) | `content.manage` |
| GET | `/admin/customers`, `/admin/customers/:id` | `customers.view` |
| POST | `/admin/customers/:id/suspend` / `reactivate` | `customers.manage` |
| GET | `/admin/risk/phones` (filters: `status`, `minRefusalPercent`) | `risk.manage` |
| POST | `/admin/risk/phones/search` (`{phone}`) | `risk.manage` |
| PUT | `/admin/risk/phones` (`{phone, status: NORMAL|FLAGGED|BLOCKED, reason}`; numbers stay out of URLs and their logs) | `risk.manage` |

### Payments, COD, returns, refunds
| Method | Path | Auth |
|---|---|---|
| GET | `/admin/orders/:id/payments` (attempts + redacted transactions) | `payments.view` |
| POST | `/admin/orders/:id/payments/verify` (manual re-check with gateway) | `payments.view` |
| POST | `/admin/orders/:id/cod-status` (`{status, reference, note}`) | `payments.cod_override` |
| GET/POST | `/admin/cod/settlements` (manual entry or CSV upload) | `cod.reconcile` |
| GET | `/admin/cod/reconciliation` (+ CSV) | `cod.reconcile` |
| GET | `/admin/returns` / `/admin/returns/:id` | `returns.view` |
| POST | `/admin/returns` (on behalf of customer, or LOST) | `returns.manage` |
| POST | `/admin/returns/:id/approve` / `reject` | `returns.manage` |
| POST | `/admin/returns/:id/pickup` (book reverse pickup) / `drop-off` | `returns.manage` |
| POST | `/admin/returns/:id/receive` / `inspect` (per-item restock / write-off / reject) | `returns.receive` |
| POST | `/admin/returns/:id/exchange` (create replacement order) | `returns.manage` |
| GET | `/admin/refunds` (filter: pending manual) | `refunds.manage` |
| POST | `/admin/refunds` (`{orderId, returnId?, items, shipping, codFee, method}`) | `refunds.manage` |
| POST | `/admin/refunds/:id/complete` (`{reference}`) / `fail` / `retry-gateway` | `refunds.manage` |

## Webhooks (`/webhooks`) — no auth cookies; signature or shared-secret verification

| Method | Path | Notes |
|---|---|---|
| POST | `/webhooks/payments/:provider` | Verify signature (403 `WEBHOOK_SIGNATURE_INVALID`), insert `webhook_events` (dedupe), enqueue, respond 200 at once, also to a repeated event. The job asks the gateway before anything changes |
| POST | `/webhooks/couriers/:courier` | If the courier supports webhooks; same pattern |
| POST | `/webhooks/twilio/status` | Delivery reports of SMS and WhatsApp; 403 `WEBHOOK_SIGNATURE_INVALID`; each report applied once |
| POST | `/webhooks/email/:provider` | Bounces/deliveries if provider supports |

## Health

| Method | Path |
|---|---|
| GET | `/health/live`, `/health/ready` |

## Background queues (BullMQ)

| Queue | Jobs | Schedule |
|---|---|---|
| `messaging` | send SMS or WhatsApp; check delivery (→ WhatsApp fallback) | on demand, 3 tries, exponential; check after 2 min (codes) or 10 min |
| `email` | send email | on demand, 5 tries, exponential |
| `images` | process upload, purge deleted images, sweep (lost jobs, unused uploads) | on demand; sweep every 30 min |
| `courier-booking` | book shipment, fetch label, sweep (lost jobs) | on demand, retries with back-off, then BOOKING_FAILED (a refusal fails at once); sweep every 5 min |
| `courier-tracking` | poll active shipments (bulk where possible) | every 30 min **[ASSUMPTION]**, per-courier rate limiter |
| `courier-city-sync` | sync serviceable cities (all configured couriers, or one on request) | daily 03:00 PKT; once at the worker's start for couriers never synced; on demand |
| `payments` | verify pending payments, process webhook events (later: gateway refunds) | attempts open for 10 min: every 5 min; events: on demand, 8 tries, exponential |
| `reservations` | expire unpaid orders, COD auto-cancel | delayed job per order + sweeper every 5 min; COD hourly at :10 |
| `revalidate` | call web revalidation | on demand |
| `maintenance` | ledger check, best-sellers, audit partitions, SLA alerts | nightly / hourly |
| `imports` | validate/apply CSV | on demand |
| `documents` | invoice and packing slip PDFs | on demand, 2 tries |
