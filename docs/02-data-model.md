# 02 · Data model

> PostgreSQL 16. TypeORM entities, migrations only. Conventions apply to every table
> unless noted. State machines for the `status` columns are in
> [03-state-machines.md](03-state-machines.md); business rules in
> [11-workflows.md](11-workflows.md).

## 0. Conventions

| Rule | Detail |
|---|---|
| Primary keys | `uuid` (v7, time-ordered) for business entities exposed in URLs; `bigint identity` for high-volume append-only tables (movements, history, logs, audit). |
| Timestamps | `created_at`, `updated_at` as `timestamptz` (UTC). Business logic uses Asia/Karachi. |
| Money | `bigint` in **minor units** (paisa for PKR). Column suffix none, type tells it; DTOs expose `{ amount: 125000, currency: "PKR" }`. Never `float`. **[ASSUMPTION]** minor units rather than `numeric`: simpler integer math and allocation. |
| Bilingual text | Paired columns `xxx_en` (NOT NULL) and `xxx_ur` (NULL allowed while draft). Chosen over JSONB or translation tables because there are exactly two languages, it keeps constraints, FTS and indexing simple. Adding a third language later = migration (see [09](09-risks-and-decisions.md)). |
| Soft delete | `deleted_at` on catalog entities, coupons, content. Orders and anything financial are **never** deleted. |
| Optimistic locking | `version int` on `orders`, `product_variants`, `products`, `store_settings`, `coupons`, `shipping_zones`, `cities`. |
| Enums | Postgres `text` + `CHECK` constraint generated from the enum in `packages/shared` (easier to extend in migrations than native enum types). |
| Actor columns | `created_by`/`updated_by` reference `staff_users.id` where staff create things. |
| No tenant IDs | Single store per deployment. |

## 1. Entity relationship overview

```mermaid
erDiagram
  CATEGORIES ||--o{ CATEGORIES : parent
  CATEGORIES ||--o{ CATEGORY_ATTRIBUTES : has
  ATTRIBUTES ||--o{ CATEGORY_ATTRIBUTES : assigned
  ATTRIBUTES ||--o{ ATTRIBUTE_VALUES : has
  CATEGORIES ||--o{ PRODUCTS : primary
  PRODUCTS ||--o{ PRODUCT_VARIANTS : has
  PRODUCTS ||--o{ PRODUCT_SPECIFICATIONS : has
  PRODUCT_VARIANTS ||--o{ VARIANT_ATTRIBUTE_VALUES : combination
  ATTRIBUTE_VALUES ||--o{ VARIANT_ATTRIBUTE_VALUES : used_in
  PRODUCTS ||--o{ PRODUCT_IMAGES : gallery
  PRODUCT_VARIANTS ||--o{ VARIANT_IMAGES : images
  IMAGES ||--o{ PRODUCT_IMAGES : ""
  PRODUCT_VARIANTS ||--o{ INVENTORY_MOVEMENTS : ledger

  CUSTOMERS ||--o{ CUSTOMER_ADDRESSES : has
  CUSTOMERS ||--o| CARTS : has
  CARTS ||--o{ CART_ITEMS : has
  CUSTOMERS ||--o{ ORDERS : places
  ORDERS ||--o{ ORDER_ITEMS : has
  ORDERS ||--o{ PAYMENTS : attempts
  PAYMENTS ||--o{ PAYMENT_TRANSACTIONS : log
  ORDERS ||--o{ FULFILLMENT_TASKS : stages
  FULFILLMENT_TASKS ||--o{ FULFILLMENT_TASK_ITEMS : checklist
  ORDERS ||--o{ SHIPMENTS : has
  SHIPMENTS ||--o{ SHIPMENT_PACKAGES : packages
  SHIPMENTS ||--o{ SHIPMENT_TRACKING_EVENTS : events
  SHIPMENTS ||--o{ DELIVERY_ATTEMPTS : attempts
  PICKUP_MANIFESTS ||--o{ MANIFEST_ITEMS : parcels
  ORDERS ||--o{ RETURN_REQUESTS : returns
  RETURN_REQUESTS ||--o{ RETURN_ITEMS : items
  ORDERS ||--o{ REFUNDS : refunds
  COUPONS ||--o{ COUPON_REDEMPTIONS : used
  COURIERS ||--o{ COURIER_CITY_COVERAGE : covers
  CITIES ||--o{ COURIER_CITY_COVERAGE : ""
  SHIPPING_ZONES ||--o{ CITIES : groups
  STAFF_USERS }o--o{ ROLES : staff_user_roles
  ROLES }o--o{ PERMISSIONS : role_permissions
```

---

## 2. Settings and content

### `store_settings` (singleton)
| Column | Type | Notes |
|---|---|---|
| id | smallint PK | `CHECK (id = 1)` |
| brand_name_en / _ur | text | |
| logo_image_id, logo_dark_image_id, favicon_image_id | uuid FK images | |
| currency_code | char(3) | `PKR` |
| currency_minor_units | smallint | 2 (display may hide decimals) |
| default_locale | text | `en` |
| contact_email, contact_phone_e164, whatsapp_e164 | text | |
| address_en / _ur | text | Printed on invoices |
| theme | jsonb | `{ light: {...tokens}, dark: {...tokens}, primaryChoice, accentChoice, radius, clay: {...} }` validated by a shared schema; see [10](10-theme-i18n-ui.md) |
| social_links | jsonb | |
| **Operational (ADMIN-editable)** | | |
| default_shipping_fee | bigint | Used for cities without a zone |
| free_shipping_threshold | bigint NULL | NULL = disabled |
| cod_enabled | bool | |
| cod_fee | bigint | 0 = none |
| cod_max_order_value | bigint NULL | |
| cod_review_order_value | bigint NULL | A first order above it adds a risk signal ([11 §3](11-workflows.md#3-cod-fraud-control)); NULL = off, seeded Rs 15,000 |
| cod_auto_cancel_hours | int | Unconfirmed COD orders auto-cancel, default 72 **[ASSUMPTION]** |
| return_window_days | int | default 7 **[ASSUMPTION]** |
| max_delivery_attempts | int | default 3 |
| low_stock_default | int | default 5 |
| stage_sla_minutes | jsonb | e.g. `{ "PENDING_CONFIRMATION": 240, "CONFIRMED": 480, ... }` for "stuck" dashboard |
| **SUPER_ADMIN-only** | | |
| order_number_prefix | text | `ORD` |
| online_payment_window_minutes | int | default 30 |
| checkout_reservation_minutes | int | default 15. Not used: stock is reserved at order placement, for `online_payment_window_minutes` |
| ga4_measurement_id, meta_pixel_id | text NULL | Empty = disabled |
| version, updated_by, updated_at | | |

The API splits updates into two endpoints (`PATCH /admin/settings/operational`,
`PATCH /admin/settings/store`) guarded by different permissions.

**Built in Phase 2** (`modules/settings`): the image columns reference `images` since
Phase 6 and accept only `BRAND` images. `updated_by` references `staff_users` since Phase 3
(`ON DELETE SET NULL`). `theme`
holds `{ primaryChoice, accentChoice, light, dark }` (`themeSchema` in
`packages/shared/theme`); clay radii stay fixed CSS tokens (doc 10 §3), so `radius`/`clay`
are not stored. Money columns are read as JS numbers through a safe-integer transformer.
Reads go through `SettingsService` (Redis `settings:v1`, 10-minute TTL, refreshed after
every update with a version guard so a stale copy never replaces a newer one); updates
require the expected `version` and return contrast warnings. The storefront reads
`GET /api/v1/store/settings` (public fields only).

### `message_templates`
`id`, `event` (built: `OTP`, `EMAIL_VERIFY`, `PASSWORD_RESET`, `ACCOUNT_EXISTS`,
`ORDER_CONFIRMATION`, `ORDER_CANCELLED`; later phases add `HANDED_TO_COURIER`, `OUT_FOR_DELIVERY`,
`DELIVERED`, `DELIVERY_FAILED`, `RETURN_APPROVED`, `RETURN_REJECTED`,
`REFUND_PROCESSED`, …), `channel` (`SMS`|`WHATSAPP`|`EMAIL`),
`locale` (`en`|`ur`), `subject` (email), `body` (Handlebars-style placeholders from a
whitelist per event, `MESSAGE_EVENTS` in `packages/shared`), `provider_template_ref` (id of
the approved WhatsApp template: Twilio's Content SID), `is_active`, `version`, `updated_by`,
timestamps. Unique `(event, channel, locale)`; a subject exactly for emails (CHECK). The rows
come from the seed; SUPER_ADMIN edits them but can't add, delete, or switch off the SMS and
email texts customers need to sign in.

### `content_pages`
`id`, `slug` (unique), `kind` (`ABOUT`, `FAQ`, `CONTACT`, `SHIPPING_POLICY`, `RETURN_POLICY`,
`PRIVACY`, `TERMS`, `CUSTOM`), `title_en/_ur`, `body_en/_ur` (sanitized rich-text HTML),
`seo_title_en/_ur`, `seo_description_en/_ur`, `status` (`DRAFT`|`PUBLISHED`), `published_at`,
audit columns. Publishing requires Urdu fields (same rule as products).

### `banners`
`id`, `placement` (`HOME_HERO`, `HOME_STRIP`, …), `title_en/_ur`, `subtitle_en/_ur`,
`cta_label_en/_ur`, `link_url`, `image_desktop_id`, `image_mobile_id`, `starts_at`,
`ends_at`, `sort_order`, `is_active`. Index `(placement, is_active, sort_order)`.

---

## 3. Media

### `images`
| Column | Notes |
|---|---|
| id uuid | |
| purpose | `CATALOG`, `BANNER`, `BRAND`, `RETURN_EVIDENCE` (private), `CATEGORY` |
| original_key | Original stored privately (for reprocessing), never served |
| mime, bytes, width, height | Of the original after auto-rotate |
| status | `PENDING`, `PROCESSING`, `READY`, `FAILED` |
| renditions | jsonb `{ thumb: { webp: {key,width,height,bytes}, jpeg: {...} }, small: …, medium: …, large: … }`. Storage keys, not URLs, so the CDN address can change |
| blur_data_url | tiny base64 WebP (~20 px) |
| alt_en / alt_ur | |
| created_by, created_at, deleted_at | Deleting enqueues removal of all renditions + original |

**Built in Phase 6** (`modules/media`):
- `status` changes through the `image` state machine, by worker jobs only. `READY` and
  `FAILED` are final: a failed upload is replaced, not retried.
- Other modules store an image id with `ImagesService.attach()` (exists, right purpose, not
  failed; it may still be processing) and drop one with `ImagesService.release()`, which
  deletes the image when nothing else uses it.
- Every column that references `images` must be listed in `IMAGE_REFERENCES`
  (`services/image-references.ts`), or its images would count as unused. An e2e test
  compares the list with the foreign keys in the database.
- Deleting is a soft delete plus a `purge` job that removes the files, then the row.

### `product_images`
`product_id`, `image_id`, `sort_order`. PK `(product_id, image_id)`. The first image is the
one shown in listings, so there is no separate "primary" flag to keep in step.

### `variant_images`
`variant_id`, `image_id`, `sort_order`. PK `(variant_id, image_id)`. Only images of the
product's gallery; taking one out of the gallery takes it off the variants too.
UI shortcut: "apply these images to all variants with Color = Red" writes rows for each
matching variant.

---

## 4. Catalog

### `categories`
| Column | Notes |
|---|---|
| id uuid, parent_id uuid NULL FK | |
| path | `ltree` of ids (e.g. `a1.b2.c3`) for subtree queries; GIST index |
| depth | smallint |
| slug | unique, ASCII |
| name_en / _ur, description_en / _ur, seo_* _en/_ur | |
| image_id | |
| is_returnable | bool NULL; set by ADMIN in the category form; top-level default true, NULL on a subcategory = inherit from parent **[decided]** |
| sort_order, is_active, status (`DRAFT`/`PUBLISHED`) | |

### `attributes`
| Column | Notes |
|---|---|
| id, code (unique, e.g. `size`, `color`, `volume`, `fabric`) | |
| name_en / _ur | |
| type | `SELECT`, `COLOR_SWATCH`, `TEXT`, `NUMBER` |
| unit | e.g. `ml`, `cm` for NUMBER (not translated) |
| filter_display | `CHECKBOX`, `SWATCH`, `RANGE`, `NONE` |
| sort_order, is_active | |

### `attribute_values`
`id`, `attribute_id`, `code`, `label_en/_ur`, `color_hex` (swatch), `numeric_value`
(NUMBER attributes used as variant values, e.g. 50, 100), `sort_order`, `is_active`.
Unique `(attribute_id, code)`.
TEXT attributes have no predefined values (free text per product, spec only).

### `category_attributes`
| Column | Notes |
|---|---|
| category_id, attribute_id | PK |
| role | `VARIANT` or `SPECIFICATION` |
| is_required | Spec must be filled to publish / variant axis must be set |
| is_filterable | Shown as a storefront filter on this category and below |
| sort_order | |

**Inheritance**: a category's effective attributes = its own + all ancestors'. A child
cannot change the role of an inherited attribute (validated). Products use the effective
attributes of their **primary category**.

**Built in Phase 5** (`modules/catalog`), with these details:
- `categories`, `attributes` and `attribute_values` carry `version` and `deleted_at`
  (soft delete); slugs and codes are unique among rows that are not deleted.
- `path` labels are the ids without hyphens; `depth` is 0 at the top level, at most 5
  levels. Changes to the tree and to assignments run under one advisory lock, and moving a
  category rewrites the paths below it.
- `status` changes through the `category` state machine. A category is **visible** only
  when it and every ancestor are published and active, so publishing order doesn't matter.
- Attributes and values have no draft status: `is_active` is their published state and
  needs the Urdu name or label. Optional category text needs Urdu once English is filled.
- An attribute's `code` and `type`, and a value's `code` and `numeric_value`, never change.
  NUMBER values get code and labels from the number (`2.5` → `2_5`, "2.5").
- Allowed `filter_display` and roles per type are in `ATTRIBUTE_TYPE_RULES`
  (`packages/shared`); TEXT is specification only and never a filter.
- A subcategory may assign an inherited attribute again to change `is_required` or
  `is_filterable`; the nearest assignment wins. The role must match along every branch,
  also checked when a category moves.
- A category moved to the top level keeps the `is_returnable` value it inherited.
- `categories.image_id` was added with the `images` table in Phase 6; deleting a category
  releases its image.

### `products`
| Column | Notes |
|---|---|
| id uuid, slug (unique, ASCII) | One slug for both languages; locale is in the URL prefix |
| primary_category_id | FK categories (should be a leaf, enforced in service) |
| name_en/_ur, short_description_en/_ur, description_en/_ur | |
| seo_title_en/_ur, seo_description_en/_ur | |
| status | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| urdu_complete | bool, recomputed on save; powers the "missing Urdu" filter |
| published_at | |
| is_featured | |
| is_returnable | NULL = inherit from primary category |
| min_price, max_price | denormalized from active variants (listing sort/filter) |
| has_stock | denormalized; any active variant with stock > 0 |
| units_sold_30d | nightly refresh, for "best-selling". Added when orders exist |
| search_en tsvector, search_ur tsvector, search_text | filled by `refresh_product_search()`, see [01 §8](01-architecture.md#8-search); not audited |
| version, created_by, updated_by, timestamps, deleted_at | |

Indexes: `(status, published_at DESC)`, `(primary_category_id, status)`, `(min_price)`,
GIN on `search_en`, `search_ur`, trigram GIN on `search_text`.

A product is **visible** in the store when it is published and its primary category is
visible (published and active, like every category above it).

### `product_categories` (additional listing categories)
`product_id`, `category_id`. PK both. Never holds the primary category.

### `product_variant_axes`
`product_id`, `attribute_id`, `sort_order`. Which VARIANT attributes this product
actually uses (a shirt may use Size+Color, a perfume only Volume).

### `product_variants`
| Column | Notes |
|---|---|
| id uuid, product_id | |
| sku | unique (global), not translated |
| barcode | NULL, unique when set (future scanning) |
| combination_key | sorted `attribute_value_id`s joined; unique `(product_id, combination_key)` |
| price, compare_at_price | bigint; `CHECK (price > 0)`, `CHECK (compare_at_price IS NULL OR compare_at_price > price)` |
| stock | int `CHECK (stock >= 0)`; **sellable** quantity (see inventory) |
| low_stock_threshold | NULL = store default |
| weight_grams | int |
| status | `ACTIVE`, `DISABLED` |
| position | sort |
| version, timestamps, deleted_at | |

Indexes: `(product_id)`, `(sku)`, partial `(stock) WHERE status='ACTIVE'` for low-stock.

### `variant_attribute_values`
`variant_id`, `attribute_id`, `attribute_value_id`. PK `(variant_id, attribute_id)`.
Index `(attribute_value_id, variant_id)` for facet filtering.

### `product_specifications`
`id`, `product_id`, `attribute_id`, `attribute_value_id` (SELECT/SWATCH; multiple rows
allowed, e.g. several fragrance notes), `text_en/_ur` (TEXT), `number_value` (NUMBER).
Unique `(product_id, attribute_id, attribute_value_id)`.

**Built in Phase 7** (`modules/catalog`, rules in `packages/shared/catalog/products.ts`):
- `status` of products and variants changes through the `product` and `product_variant`
  state machines (doc 03 §9). `productIssues()` decides what is missing before publishing;
  the API returns the same list as `issues`, and the admin shows it as a checklist.
- A **published product stays publishable**: an edit that adds an issue is refused. Issues
  that were there already (its category gained a required attribute) don't block other
  edits, such as correcting a price.
- The primary category must have no subcategories when a product is saved. Adding a
  subcategory below a category with products later is allowed.
- Moving a product to another category drops the specifications (and unused axes) that
  category does not have. It is refused while variants use such an axis.
- Axes can't change once there are variants, except their order. At most 3 axes and 200
  variants per product. A product without axes has one variant, with an empty combination.
- SKUs are upper case; without one the API makes it from the slug and the value codes
  (`LINEN-KURTA-NAVY-M`, then `-2`, …). SKU, barcode and combination are unique among
  variants that are not deleted.
- A product's `version` covers its details, specifications, axes and gallery. Each variant
  has its own `version`; changing one leaves the product's alone.
- Deleting is a soft delete. A product must not be published, and it or the variant must
  have no stock. Deleting a product deletes its variants and releases its images.
- Attributes, values and categories that products use can't be removed, unassigned or
  moved away from them (`ATTRIBUTE_IN_USE`, `CATEGORY_HAS_PRODUCTS`).
- **Lock order**: the catalog structure advisory lock (shared for product edits, exclusive
  for changes to the tree and assignments), then variants by id, then the product.

---

## 5. Inventory

### `inventory_movements` (append-only)
| Column | Notes |
|---|---|
| id bigint identity | |
| variant_id | |
| type | `INITIAL`, `IMPORT`, `SALE`, `CANCELLATION_RELEASE`, `ORDER_EDIT`, `RETURN_RESTOCK`, `DAMAGED_WRITE_OFF`, `MANUAL_ADJUSTMENT`, `EXCHANGE_OUT` |
| quantity_delta | int (negative = out) |
| stock_after | int — value of `product_variants.stock` after this movement |
| reason | text; **required** for `MANUAL_ADJUSTMENT` and `DAMAGED_WRITE_OFF` |
| reference_type, reference_id | `ORDER`, `RETURN`, `IMPORT_JOB`, … |
| actor_type, actor_id | STAFF / CUSTOMER / SYSTEM / JOB |
| created_at | |

Rules (enforced in `InventoryService`, the only writer of `stock`):
- Each stock change is one DB transaction: conditional `UPDATE product_variants SET stock = stock + :delta WHERE id = :id AND stock + :delta >= 0 RETURNING stock` + insert movement. If the update affects 0 rows → out of stock error. This makes overselling impossible under concurrency without explicit locks.
- Nightly job checks `stock = SUM(quantity_delta)` per variant and alerts Sentry on mismatch.
- DB trigger blocks UPDATE/DELETE on this table.

Index `(variant_id, id)` (also the cursor of the history list), `(reference_type, reference_id)`.

**Built in Phase 7** (`modules/inventory`):
- `InventoryService.change()` applies several variants at once, always in id order, inside
  the caller's transaction. Checkout, returns and imports will use it.
- `InventoryService.adjust()` is the manual change: `MANUAL_ADJUSTMENT`, or
  `DAMAGED_WRITE_OFF` with a negative quantity, always with a reason. Stock is at most
  1,000,000 per variant.
- The ledger check is the `inventory-ledger` maintenance job at 04:00 Asia/Karachi.
- Since Phase 11 the inventory list also shows `committed` and `onHand` from the view
  `v_variant_stock` (`variant_id`, `stock`, `committed`, `on_hand`).

**Why "stock" is sellable stock**: an order decrements stock when it is placed (`SALE`),
which *is* the reservation; Redis holds the reservation's expiry. Physical on-shelf
quantity for staff = `stock + committed`, where committed = quantities in orders not yet
handed to the courier (`COMMITTED_ORDER_STATUSES` in `packages/shared`; computed view
`v_variant_stock`). Details in
[11-workflows.md §2](11-workflows.md#2-stock-reservation).

---

## 6. Identity

### `staff_users`
| Column | Notes |
|---|---|
| id uuid | UUIDv7 |
| full_name, email (citext, unique), phone_e164 NULL | |
| password_hash NULL | scrypt, `scrypt$N$r$p$salt$hash`. NULL until an invite is accepted; `CHECK (status <> 'ACTIVE' OR password_hash IS NOT NULL)` |
| status | `INVITED`, `ACTIVE`, `DEACTIVATED`; changes only through the `staff-user` machine ([03 §9](03-state-machines.md#7-staff-users)) |
| password_change_required | true for the seeded SUPER_ADMIN's temporary password; every route but `password/change` and `me` answers 403 `PASSWORD_CHANGE_REQUIRED` until it is changed |
| perms_version int | Copied into access tokens as `pv`. Bumped on deactivation, role change, a role's permission edit and password change; a token with an old `pv` is refused at once |
| last_login_at, failed_login_count, locked_until | Lockout: 5 wrong passwords lock the account for 15 minutes (`StaffAuthRules`). Updated with one atomic SQL statement and not audited as entity changes (`auth.login_failed` / `auth.locked` record them) |
| preferred_locale | `en`/`ur`: language of invite and reset emails |
| created_by NULL, version, timestamps | |

### `roles`, `permissions`, `role_permissions`, `staff_user_roles`
- `roles`: `id`, `code` (unique, `^[A-Z][A-Z0-9_]{1,39}$`: `SUPER_ADMIN`, `ADMIN`, `PICKER`, `VERIFIER`, `PACKER`, custom…), `name`, `description`, `is_system` (system roles can't be deleted; SUPER_ADMIN can't be edited), `version`, timestamps.
- `permissions`: `code` PK (e.g. `orders.confirm`), `group`, `description`. Seeded from `packages/shared`; never edited in UI.
- `role_permissions`: `role_id` (cascade), `permission_code` (restrict). SUPER_ADMIN has **no rows**: it holds every permission implicitly (`effectivePermissions`), so new permissions never need a grant. SUPER_ADMIN-only permissions can never be inserted for another role (`isGrantablePermission`).
- `staff_user_roles`: `staff_user_id` (cascade), `role_id` (restrict: a role in use can't be deleted), `assigned_by`, `assigned_at`.

Role and assignment changes are audited centrally (`role.*`, `role_permission.create/delete`
with entity id `role_id:code`, `staff_user_role.create/delete` with `staff_user_id:role_id`).
### `customers`
| Column | Notes |
|---|---|
| id uuid | |
| full_name NULL | Unknown until a customer who signed up with a code fills it in |
| email citext NULL, email_verified_at | partial unique on email where not anonymized |
| phone_e164 NULL, phone_verified_at | partial unique on phone where not anonymized |
| password_hash NULL | Phone-OTP-only customers have none |
| preferred_locale | `en`/`ur`, decides SMS/email language |
| status | `ACTIVE`, `SUSPENDED`, `DELETED` |
| marketing_opt_in | bool (future) |
| failed_login_count, locked_until, last_login_at | |
| anonymized_at | Set on account deletion |
| timestamps | |
`CHECK (email IS NOT NULL OR phone_e164 IS NOT NULL OR anonymized_at IS NOT NULL)`.

### `customer_addresses`
`id`, `customer_id`, `label`, `full_name`, `phone_e164`, `city_id`, `area`,
`address_line1`, `address_line2`, `landmark`, `postal_code`, `is_default`, timestamps.
At most 20 per customer and one default (partial unique index); the first address is the
default, and deleting the default passes it on.

### `auth_tokens` (email links)
`id`, `subject_type` (`CUSTOMER`|`STAFF`), `subject_id`, `purpose` (`EMAIL_VERIFY`,
`PASSWORD_RESET`, `STAFF_INVITE`), `token_hash` (SHA-256, unique), `target` (email being
verified), `expires_at`, `used_at`, `created_at`. Single-use: consumed with one
`UPDATE … WHERE used_at IS NULL AND expires_at > now() RETURNING`, and issuing a new link
voids the subject's older unused links of the same purpose. Staff invites last 72 hours,
password resets 60 minutes, email confirmations 24 hours. The raw token travels only in the emailed link's URL fragment.
OTPs and refresh tokens live in **Redis** (see [01 §5](01-architecture.md#5-authentication-and-sessions)).

---

## 7. Geography, shipping and couriers

### `shipping_zones`
`id`, `name` (citext, unique), `fee` (bigint), `free_shipping_threshold` NULL (overrides
store default), `is_active`, `version`. Cities of an inactive zone pay the default fee.
Deleting a zone sends its cities back to the default fee.

### `cities`
`id`, `name_en`, `name_ur`, `province`, `shipping_zone_id` NULL (NULL → store default
fee), `is_active`, `aliases` text[] (spelling variants for matching courier city lists).
`version`. Unique `(province, name_en)`. A city that addresses use cannot be deleted
(`CITY_IN_USE`), only deactivated.

### `couriers`
`id`, `code` (`POSTEX`, `TCS`, `MOCK`), `name`, `is_active`, `tracking_url_template`
(e.g. `https://…/{trackingNumber}`), `sort_order`, `version`.
Credentials are **not** stored here — env vars only.

**Built in Phase 12** (`modules/couriers`). What a courier's API can do (`bookingUpdate`,
`reattempt`, `reversePickup`, `codSettlementApi`, `webhooks`, `bulkTracking`) is declared by its
`CourierProvider`, not stored: there is one source for it. A courier is *available* when it is
active **and** its provider is configured. The seed adds MOCK (active; its provider exists only
with `MOCK_COURIER`, never in production), POSTEX and TCS (inactive, providers not built: L2, L3).

### `courier_city_coverage`
| Column | Notes |
|---|---|
| courier_id, city_id | unique pair |
| courier_city_code, courier_city_name | as the courier calls it |
| api_serviceable | bool from last sync |
| api_cod_available | bool |
| admin_override | `NULL`, `ALLOW`, `BLOCK` |
| override_reason, override_by, override_at | |
| last_synced_at | |

Effective serviceable = `admin_override` if set, else `api_serviceable`.

**Built in Phase 12**: `serviceability()` in `packages/shared/couriers` gives `SERVED`, `BLOCKED`,
`NOT_SERVED`, `COD_NOT_AVAILABLE` or `UNAVAILABLE`. `ALLOW` includes cash on delivery (staff allow
a city when they know the courier delivers there as usual). A city without a row (never synced)
is not served. The nightly sync upserts a row for every city we have, matching the courier's
names to `name_en` and `aliases` (letters and digits only, any case); sync writes are not
audited, overrides are (`courier_city_coverage.update`).

### `courier_status_mappings`
`courier_id`, `external_code`, `external_label`, `shipment_status` (our enum, NULL =
ignore/informational), `is_failure_reason` + `failure_reason` (maps courier failure
codes to our reasons). Unique `(courier_id, external_code)`.

### `courier_unmapped_statuses`
`courier_id`, `external_code`, `external_label`, `first_seen_at`, `last_seen_at`,
`occurrences`, `sample_payload` (redacted). Shown in admin so someone adds a mapping.

---

## 8. Carts

- **Guest cart**: Redis hash `cart:g:{cartId}` (`variantId → position:quantity`) +
  `cart:g:{cartId}:meta` (revision, coupon code, updated_at), TTL 30 days sliding. Written by
  Lua scripts that check the revision, so clicks at the same time are not lost. `cartId` in
  the httpOnly cookie `sa_cart` (Path `/api`); an id the API did not make is not used.
- **Customer cart**: tables below (survives Redis loss, visible across devices).

### `carts`
`id`, `customer_id` (unique), `coupon_code` NULL, `updated_at`.

### `cart_items`
`cart_id`, `variant_id`, `quantity`, `added_at`. PK `(cart_id, variant_id)`.

Rules, limits and the merge on sign-in: [11 §11](11-workflows.md#11-cart-and-totals).

---

## 9. Orders

**Built in Phase 11**: the four tables below. They hold only the columns used so far; those
marked *later* come with the phase that needs them. Phase 12 added the confirmation, hold and
courier columns of `orders`, `order_edits` and `order_notes`. The app role cannot delete rows from
orders, their lines and discounts, or payments.

### `orders`
| Column | Notes |
|---|---|
| id uuid | Internal |
| order_number | unique, `ORD-2026-000123` |
| tracking_token | unique, 32 random bytes base64url (≈43 chars) |
| kind | *later (returns)*: `STANDARD`, `REPLACEMENT` (exchange or reship created from a return) |
| parent_order_id, source_return_id | *later (returns)*: for REPLACEMENT |
| customer_id NULL | NULL for guests until linked |
| locale | language at checkout (messages + invoice) |
| payment_method | `ONLINE`, `COD` |
| status | order state machine |
| payment_status | aggregate payment state |
| held_from_status | while `status = ON_HOLD`: `CONFIRMED`, `PICKING`, `VERIFYING` or `PACKING` (CHECK). Set before the hold, cleared after the release |
| contact_name, contact_phone_e164, contact_email | |
| ship_full_name, ship_phone_e164, ship_city_id, ship_city_name_en / _ur, ship_area, ship_address_line1, ship_address_line2, ship_landmark, ship_postal_code | snapshot; both city names, so a renamed city doesn't change old orders |
| currency | |
| subtotal, discount_total, shipping_fee, cod_fee, tax_total (0 for now), total | bigint |
| paid_total, refunded_total | bigint |
| coupon_id, coupon_code | snapshot |
| selected_courier_id | chosen at confirmation; changed by an edit to a city the courier does not serve |
| shipping_fee_override | delivery fee set by staff, before a free-shipping coupon; NULL = the rate of the city |
| reservation_expires_at | end of the online payment window; required while `PENDING_PAYMENT` (CHECK) |
| requires_manual_review | COD risk flag, or a payment that came late |
| risk_score, risk_signals jsonb | list of `RiskSignal` codes |
| delivery_attempt_count | *later (shipments)* |
| customer_note | |
| confirmed_at, confirmed_by | set by `CONFIRM`; staff notes are rows of `order_notes` |
| cancelled_at, cancelled_by_type, cancelled_by, cancel_reason_code, cancel_note | |
| delivered_at | *later (shipments)*: starts the return window |
| placed_ip, placed_user_agent | for risk |
| ga_client_id, fbp, fbc | *later (analytics)*: for server-side analytics dedupe (optional) |
| purchase_event_sent_at | *later (analytics)*: dedupe purchase tracking |
| version, created_at, updated_at | |

CHECKs: `total = subtotal − discount_total + shipping_fee + cod_fee + tax_total`, no negative
amounts, `coupon_id` and `coupon_code` together or not at all.
Indexes: `(status, created_at)`, `(payment_status)`, `(customer_id, created_at)`,
`(contact_phone_e164, created_at)`, `(contact_email)`, `(placed_ip, created_at)`,
`(created_at)`, `(ship_city_id)`, `(coupon_id)`, partial `(reservation_expires_at) WHERE status = 'PENDING_PAYMENT'`.

### `order_number_counters`
`year` (int PK), `last_value`. The next number comes from an upsert that adds 1 and returns
the value, inside the order transaction (gap-free per year, resets each Karachi calendar year). Format from
settings.

### `order_items`
| Column | Notes |
|---|---|
| id, order_id, position | unique `(order_id, position)` |
| product_id, variant_id | FKs kept for linking, but display uses snapshot |
| sku, product_slug | snapshot |
| product_name_en / _ur | snapshot |
| variant_options | jsonb snapshot, one entry per axis with the attribute and value names in both languages; labels such as "M / Navy" are made from it |
| image_id | FK. The picture on an order is kept when it is removed from the product |
| is_returnable | snapshot |
| unit_price, compare_at_price | at purchase |
| quantity | current quantity (after edits). 0: removed by an edit; the row stays (records of money are never deleted) and customers do not see it |
| line_subtotal | unit_price × quantity |
| discount_amount | allocated share of order discount (needed for partial refunds) |
| line_total | |
| quantity_cancelled, quantity_returned, quantity_refunded | *later (Phase 12, returns)* |
| tax_amount | 0 for now (room for GST) |

### `order_discounts`
`id`, `order_id`, `source` (`COUPON`, `MANUAL_ADMIN`), `coupon_id`, `code`, `type`,
`amount`, `created_by` (staff, for `MANUAL_ADMIN`), `created_at`. Per-item allocation lives on
`order_items.discount_amount`. At most one `MANUAL_ADMIN` row per order (partial unique index);
a removed coupon or staff discount keeps its row with `amount` 0.

### `order_edits`
`id`, `order_id`, `edited_by`, `reason`, `parts` text[] (`CONTACT`, `ADDRESS`, `ITEMS`,
`CHARGES`), `changes` jsonb (before/after per field, personal data masked, and per line),
`total_before`, `total_after`, `balance_action` (`NONE`, `REFUND_DUE`, `COLLECT_DIFFERENCE`,
`COD_AMOUNT_UPDATED`), `balance_amount` (to refund, to collect, or the new COD amount),
`restarted` (back to CONFIRMED), `courier_action` (`NONE`, `UPDATE`, `REBOOK`, `CANCEL`),
`created_at`. Append-only. **Built in Phase 12.**

### `order_notes`
`id`, `order_id`, `kind` (`NOTE`, `CALL_REACHED`, `CALL_UNREACHABLE`), `body` (required for
`NOTE`), `created_by`, `created_at`. Append-only. **Built in Phase 12**: staff notes and the
confirmation call log.

### `status_history` (all state machines)
| Column | Notes |
|---|---|
| id bigint | |
| entity_type | `ORDER`, `PAYMENT`, `SHIPMENT`, `RETURN`, `FULFILLMENT_TASK`, `REFUND`, `STAFF_USER`, `CATEGORY`, `PRODUCT`, `PRODUCT_VARIANT` |
| entity_id | uuid |
| order_id | denormalized for the order timeline |
| field | `status`, `payment_status` |
| from_status, to_status | `from_status` null when a record is created in its initial status |
| event | transition event name from the machine table, e.g. `CONFIRM`, `COURIER_DELIVERED` |
| actor_type, actor_id | STAFF / CUSTOMER / SYSTEM / WEBHOOK / JOB |
| reason_code, note | |
| metadata jsonb | e.g. courier code, task id |
| created_at | |
Index `(order_id, created_at)`, `(entity_type, entity_id, created_at)`. Append-only
(revoked UPDATE/DELETE/TRUNCATE for the app role + `forbid_modification()` trigger; built
in Phase 1).

---

## 10. Payments

### `payments`
One row per **online** payment attempt (Phase 11). What a COD order owes is on the order
(`payment_status`, `total`); the columns marked COD come with the settlements phase.

| Column | Notes |
|---|---|
| id, order_id | |
| provider | `MOCK`, `RAPID`, … |
| status | see payment attempt machine |
| amount, currency | |
| provider_payment_id | gateway's reference |
| redirect_url | hosted page URL, short-lived |
| attempt_no | unique per order |
| initiated_at, completed_at | The window's end is the order's `reservation_expires_at` |
| failure_code, failure_message | `NEEDS_REFUND` = money arrived that must go back ([03 §2](03-state-machines.md#2-order-payment-status-orderspayment_status)) |
| cod_collected_at, cod_settled_at, courier_settlement_id | *later*: COD only |

Unique: `(provider, provider_payment_id)`; partial, one `SUCCEEDED` attempt per order.

### `payment_transactions` (append-only gateway log)
`id`, `payment_id`, `order_id`, `provider`, `operation` (`INITIATE`, `VERIFY`, `WEBHOOK`,
`REFUND`, `REFUND_STATUS`), `direction` (`OUTBOUND`/`INBOUND`), `http_status`,
`request` jsonb (redacted), `response` jsonb (redacted), `provider_event_id`,
`duration_ms`, `error`, `created_at`. The browser's return is not logged: it proves nothing.
Index `(order_id, created_at)`, `(payment_id)`, `(provider, provider_event_id)`.
UPDATE, DELETE and TRUNCATE are revoked and blocked by the trigger.

### `webhook_events`
`id`, `source` (`PAYMENT:RAPID`, `COURIER:POSTEX`, `TWILIO`, …), `event_id`,
`received_at`, `processed_at`, `status` (`RECEIVED`, `PROCESSED`, `IGNORED`, `FAILED`),
`payload_hash`, `error`. **Unique `(source, event_id)`** — insert-first idempotency.
Created in Phase 9 for Twilio's delivery reports. A payment event stays `RECEIVED` until its
job has asked the gateway, and is `FAILED` when the job gives up.

### `refunds`
| Column | Notes |
|---|---|
| id, order_id, return_request_id NULL, payment_id NULL | |
| amount | |
| breakdown | jsonb `{ items: […], shipping: x, codFee: y }` |
| method | `GATEWAY`, `BANK_TRANSFER`, `JAZZCASH`, `EASYPAISA`, `CASH`, (`STORE_CREDIT` reserved, not built) |
| status | `PENDING`, `PROCESSING`, `COMPLETED`, `FAILED`, `CANCELLED` |
| payee_details | encrypted jsonb (account title/IBAN/wallet number) — app-level encryption with a key from env |
| reference | bank/wallet transaction ref or gateway refund ID (required to complete) |
| reason_code, note | |
| created_by, processed_by, processed_at | |

### `refund_items`
`refund_id`, `order_item_id`, `quantity`, `amount`.

### `courier_settlements` / `courier_settlement_items`
- `courier_settlements`: `id`, `courier_id`, `reference`, `settlement_date`, `gross_cod`, `courier_charges`, `net_amount`, `source` (`API`, `MANUAL`), `recorded_by`, `note`.
- `courier_settlement_items`: `settlement_id`, `shipment_id`, `payment_id`, `cod_amount`, `charges`.

---

## 11. Fulfillment

### `fulfillment_tasks`
| Column | Notes |
|---|---|
| id, order_id | |
| stage | `PICK`, `VERIFY`, `PACK` |
| round | 1, 2, … (re-pick after a mismatch, or because the items changed); unique per order and stage |
| status | `WAITING`, `CLAIMED`, `DONE`, `REJECTED` (verify mismatch), `BLOCKED` (issue), `CANCELLED` |
| assigned_to | staff; set on claim or ADMIN assignment |
| claimed_at, completed_at, completed_by | |
| mismatch_task_id | on a re-pick: the VERIFY task that sent it back; its items say what was wrong |
| result_note | the verifier's note |
Partial unique `(order_id) WHERE status IN ('WAITING','CLAIMED','BLOCKED')` — one active
task per order. Index `(stage, status, created_at)` for queues.

### `fulfillment_task_items`
`task_id`, `order_item_id`, `quantity_expected`, `quantity_checked`, `checked_at`,
`checked_by`, `scanned_value` (barcode or SKU, when it was scanned), `issue` (`OUT_OF_STOCK`, `DAMAGED`,
`MISMATCH_WRONG_ITEM`, `MISMATCH_QTY`, `MISSING`), `issue_note`.

### `fulfillment_issues`
`id`, `order_id`, `task_id`, `order_item_id`, `type` (`OUT_OF_STOCK`, `DAMAGED`),
`quantity`, `reported_by`, `status` (`OPEN`, `RESOLVED`), `resolution` (`FOUND`,
`SUBSTITUTED`, `LINE_CANCELLED`, `WAIT_FOR_RESTOCK`, `ORDER_CANCELLED`, and
`REPLACED_FROM_STOCK` for damage the picker replaced at once), `resolved_by`, `resolved_at`,
`resolution_note`, `note`. An issue that waits for stock stays `OPEN` with its resolution set.

---

## 12. Shipments

### `shipments`
| Column | Notes |
|---|---|
| id, order_id, courier_id | |
| direction | `FORWARD`, `REVERSE` (customer return pickup) |
| return_request_id | for REVERSE |
| status | shipment state machine |
| tracking_number, courier_reference | unique `(courier_id, tracking_number)` |
| courier_charges | bigint NULL; what the courier billed (forward, RTO, reverse pickup), paid by the store |
| cod_amount | amount the courier should collect (0 for ONLINE) |
| declared_value | the order's total |
| booking_request, booking_response | jsonb (redacted; name, phone and address masked) |
| booked_at, booked_by | `booked_by` is the packer who asked for the booking |
| booking_attempts, last_booking_error | |
| label_file_key, label_format | stored in private bucket, streamed through the API |
| label_revision, last_label_error | a changed booking needs a new label: the revision goes up and the key is emptied |
| manifest_id | |
| handed_over_at, delivered_at, returned_at | |
| last_external_status, last_tracked_at, next_poll_at | polling |
| cancelled_at, cancel_reason | |
Partial unique `(order_id) WHERE direction='FORWARD' AND status NOT IN ('CANCELLED','BOOKING_FAILED')`.
Index `(status, next_poll_at)` for the polling job. Phase 13 built the booking and label columns;
charges, manifest, tracking dates and `return_request_id` come with the phases that fill them.

### `shipment_packages`
`shipment_id`, `package_no`, `weight_grams`, `length_cm`, `width_cm`, `height_cm`.

### `shipment_tracking_events`
`id`, `shipment_id`, `external_code`, `external_label`, `mapped_status`, `location`,
`event_at`, `received_via` (`WEBHOOK`, `POLL`, `MANUAL`), `raw` (redacted),
`dedupe_hash` unique.

### `delivery_attempts`
`id`, `shipment_id`, `order_id`, `attempt_no`, `outcome` (`DELIVERED`, `FAILED`),
`failure_reason` (`CUSTOMER_UNAVAILABLE`, `WRONG_ADDRESS`, `REFUSED`,
`RESCHEDULE_REQUESTED`, `PHONE_OFF`, `OUT_OF_ZONE`, `OTHER`), `courier_remark`,
`attempted_at`, `decision` (`REATTEMPT`, `RETURN_TO_ORIGIN`), `decision_note`,
`decided_by`, `decided_at`, `address_changed` bool.

### `pickup_manifests` / `manifest_items`
- `pickup_manifests`: `id`, `manifest_number` (`MAN-20261213-TCS-01`), `courier_id`, `status` (`OPEN`, `HANDED_OVER`, `CANCELLED`), `rider_name`, `rider_phone`, `parcel_count`, `created_by`, `handed_over_at`, `handed_over_by`, `pdf_file_key`.
- `manifest_items`: `manifest_id`, `shipment_id` (unique while manifest not cancelled), `added_by`, `added_at`, `scan_method` (`SCAN`, `SELECT`).

---

## 13. Returns

### `return_requests`
| Column | Notes |
|---|---|
| id, rma_number (`RET-2026-000045`) | |
| order_id, customer_id NULL | |
| type | `CUSTOMER_RETURN`, `DAMAGED_ITEM`, `WRONG_ITEM`, `RTO`, `LOST_IN_TRANSIT` |
| status | return state machine |
| initiated_by | `CUSTOMER`, `ADMIN`, `SYSTEM` (RTO) |
| reason_code, customer_note | |
| return_method | `REVERSE_PICKUP`, `DROP_OFF`, `COURIER_RTO`, `NONE` (keep item) |
| reverse_shipment_id | |
| resolution | `REFUND`, `EXCHANGE`, `MIXED`, `RESHIP` |
| approved_by/at, rejected_by/at, rejection_reason | |
| received_at, received_by, inspected_at, inspected_by | |
| refund_shipping | bool decision |
| closed_at | |

### `return_items`
`id`, `return_request_id`, `order_item_id`, `quantity`, `reason_code`, `resolution`
(`REFUND`, `EXCHANGE`), `exchange_variant_id`, `qty_received`, `qty_restocked`,
`qty_written_off`, `qty_rejected` (broken/used by customer: no refund),
`rejection_reason`, `inspection_note`, `customer_confirmed_unused` bool.

### `return_attachments`
`return_request_id`, `image_id` (purpose `RETURN_EVIDENCE`, private), `uploaded_at`.

---

## 14. Coupons

### `coupons`
| Column | Notes |
|---|---|
| id, code (citext, unique while not deleted), description | the code is stored in upper case; the description is for staff |
| type | `PERCENTAGE`, `FIXED`, `FREE_SHIPPING` |
| value | percent (basis points) or amount |
| max_discount | cap, NULL = none |
| min_order_value | |
| starts_at, ends_at | |
| usage_limit_total, usage_limit_per_customer | |
| times_used | maintained transactionally |
| scope | `ALL`, `CATEGORIES`, `PRODUCTS` |
| exclude_sale_items | bool (variant with compare_at_price) |
| payment_method_restriction | `ANY`, `ONLINE`, `COD` |
| is_active, version, audit columns, deleted_at | |

### `coupon_categories`, `coupon_products`
Scope tables. Category scope includes descendants. How every rule works:
[11 §12](11-workflows.md#12-coupon-rules).

### `coupon_redemptions`
`id`, `coupon_id`, `order_id` (unique), `customer_id` NULL, `phone_e164` (per-customer
limit also counts guest orders by phone), `discount_amount`, `status` (`ACTIVE`,
`REVERSED`), `created_at`, `reversed_at`.
Per-customer limit counts `ACTIVE` redemptions by customer_id **or** phone. Written with the
order since Phase 11 (`order_id` is a foreign key).

---

## 15. Risk, messaging, imports

### `phone_risk_profiles`
`id` (uuid, so that audit entries don't carry the number), `phone_e164` (unique), `cod_orders`, `delivered`, `refused`, `returned_rto`, `cancelled`,
`unreachable`, `last_refused_at`, `status` (`NORMAL`, `FLAGGED`, `BLOCKED`), `status_reason`,
`status_set_by`, `status_set_at`, timestamps. A row appears with the first COD order or when
staff set a status. `cod_orders` and `cancelled` are counted since Phase 11, `unreachable`
(confirmation calls nobody answered, any payment method) since Phase 12, `delivered`,
`refused` and `returned_rto` once shipments exist.

### `message_logs`
`id`, `channel` (`SMS`, `WHATSAPP`, `EMAIL`), `recipient` (E.164 or email),
`template_event`, `locale`, `provider`, `provider_message_id`, `status` (`QUEUED`, `SENT`,
`DELIVERED`, `FAILED`, `UNDELIVERED`), `error_code`, `error_message`, `attempts`,
`fallback_of_id` (WhatsApp row points to the failed SMS row), `order_id`, `customer_id`,
`body_preview` (codes and links stored **redacted**), `created_at`, `updated_at`.
Staff emails are logged too. `fallback_of_id` is unique: one fallback per message. Status
changes go through the message state machine (`packages/shared`).
Index `(provider, provider_message_id)`, `(order_id)`, `(recipient, created_at)`.

### `import_jobs` / `import_job_rows`
- `import_jobs`: `id`, `kind` (`PRODUCTS`), `file_key`, `status` (`UPLOADED`, `VALIDATING`, `PREVIEW_READY`, `APPLYING`, `COMPLETED`, `FAILED`, `CANCELLED`), `rows_total`, `rows_valid`, `rows_invalid`, `created_by`, timestamps.
- `import_job_rows`: `job_id`, `row_no`, `data` jsonb, `action` (`CREATE`, `UPDATE`, `SKIP`), `errors` jsonb.

---

## 16. Audit log

### `audit_logs` — partitioned by month on `created_at`
| Column | Notes |
|---|---|
| id bigint, created_at | PK `(id, created_at)` |
| actor_type | `STAFF`, `CUSTOMER`, `GUEST`, `SYSTEM`, `WEBHOOK`, `JOB` |
| actor_id, actor_roles text[] | |
| action | `product.update`, `order.cancel`, `auth.login_failed`, … |
| entity_type, entity_id | |
| before, after, diff | jsonb, redacted |
| ip inet, user_agent, request_id | |
| metadata | |

- Captured centrally: a TypeORM subscriber records entity inserts/updates/deletes
  (with before/after from the loaded entity), and a NestJS interceptor + `@Audit()`
  decorator records actions that are not plain entity changes (login, export, booking).
  Request context (actor, IP, request ID) comes from `nestjs-cls`.
- Redaction list in `packages/shared` (`password*`, `*token*`, `otp`, `secret`, card-ish
  fields, `payee_details`).
- **Append-only at DB level**: the app connects as `app_rw`, which has only
  `INSERT, SELECT` on `audit_logs` (and on other append-only tables:
  `inventory_movements`, `status_history`, `payment_transactions`). A `BEFORE UPDATE OR
  DELETE` trigger raises as a second guard. Migrations run as a separate `app_owner` role.
- Indexes per partition: `(entity_type, entity_id, created_at)`, `(actor_id, created_at)`,
  `(action, created_at)`, BRIN on `created_at`.
- **Built in Phase 2**: `entity_id` is `text` (uuid for most entities, `1` for
  store_settings); `entity_type`/`entity_id` are null for actions without an entity.
  Partitions are UTC months named `audit_logs_yYYYYmMM`, plus `audit_logs_default` for rows
  whose month has no partition yet. `ensure_audit_log_partitions(n)` (SECURITY DEFINER,
  owned by `app_owner`, executable by `app_rw`) creates this and the next *n* months, adds
  the TRUNCATE trigger and revokes UPDATE/DELETE/TRUNCATE on each new partition; the
  worker's daily `maintenance` job (03:30 Asia/Karachi) keeps 3 months ready. A month whose
  rows already sit in the default partition is skipped and reported to Sentry. Detaching
  and exporting partitions older than 24 months is still to be built (Phase 22).
- Growth: ~500 orders/day × ~40 audited events ≈ 20k rows/day ≈ 7–8M rows/year: fine.
  A monthly job creates next month's partition; retention 24 months online, older
  partitions detached and exported to cold storage (Parquet/CSV gzip). Retention of 24 months **decided** (Q15).

---

## 17. Seed data

- SUPER_ADMIN from env (`SEED_SUPERADMIN_EMAIL`, `SEED_SUPERADMIN_NAME`,
  `SEED_SUPERADMIN_PASSWORD`; `password_change_required = true`). Skipped once any
  SUPER_ADMIN exists, so the env values never overwrite a real account.
- System roles + permissions. New permission codes are inserted on every run; existing
  system roles receive only permissions that are new in this run, so a SUPER_ADMIN's
  edits to ADMIN/PICKER/VERIFIER/PACKER are never undone (built in Phase 3).
- Cities of Pakistan with Urdu names (Phase 9). No zones: fees are the store's own, so every
  city pays the default fee until an ADMIN makes zones.
- Message templates (en/ur). Missing ones are added; edited ones are never overwritten.
- Mock courier with full coverage; PostEx/TCS rows inactive.
- **Clothing demo**: Clothing > Men > Shirts, Clothing > Women > Kurtas; attributes Size
  (VARIANT), Color (VARIANT, swatch), Fabric (SPEC), Fit (SPEC).
- **Perfume demo**: Fragrance > Eau de Parfum; Volume (VARIANT, number ml), Bottle Type
  (VARIANT), Fragrance Notes (SPEC, multi), Concentration (SPEC).
- The demo catalogs are a command of their own, `pnpm db:seed:demo` (Phase 7): a real store
  runs `pnpm db:seed` too and must not get them. They go through the services as the first
  active SUPER_ADMIN, with drawn placeholder pictures, and are skipped where present.
- The demo command also adds two shipping zones and four coupons (`WELCOME10`, `SAVE500`,
  `PERFUME15`, `SHIPFREE`; Phase 10).
- All demo catalog content in English and Urdu; banners and content pages later.
