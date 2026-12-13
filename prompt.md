You are a senior full-stack architect. I am building a reusable e-commerce platform.
DO NOT WRITE CODE YET. Your first job is to produce a design and a phased plan that I
will review before we start implementing.

## Tech stack (fixed)
- Backend: NestJS, TypeORM, PostgreSQL, Redis (+ BullMQ for background jobs)
- Frontend: Next.js with SSR, Redux Toolkit, Formik + Yup, Ant Design, SCSS (Sass
  modules for component styles + shared partials for mixins/breakpoints)
- API documentation: Swagger/OpenAPI for every endpoint (DTOs, auth, error responses)
- Component documentation: Storybook for all reusable React components, with stories for
  light/dark theme and LTR/RTL direction
- Monorepo: pnpm workspaces + Turborepo
  - apps/api (NestJS), apps/web (Next.js)
  - packages/shared for shared types, enums, status constants and validation limits, so
    Yup schemas and class-validator DTOs stay in sync
  - Docker Compose for Postgres and Redis
- Error reporting: Sentry for both api and web (source maps, release tracking, scrub PII
  and secrets before sending)
- E2E tests: Playwright
- Timezone: Asia/Karachi. Store timestamps as `timestamptz` (UTC); all business logic
  (reports, "today", dashboards, SLA timers, coupon validity, scheduled jobs) and all
  display use Asia/Karachi.

## Business goal
A storefront where customers buy products and pay either ONLINE or by CASH ON DELIVERY
(COD). The platform must be product-agnostic: the same codebase should work for a
clothing brand, a perfume brand, or any other product type, configured entirely from
the admin panel.

## Store model
Single-store deployment: one installation = one brand. Do NOT add tenant/store IDs to
tables. Store-level configuration (brand name, logo, currency, theme colors, contact info,
shipping fees, COD rules, SMS templates, analytics IDs) lives in a single settings record
editable from the admin panel. Rebranding for a different client means a new deployment
with different settings and seed data, not code changes.

## Theme
- Light and dark themes; default is LIGHT. Customers can switch on the storefront; the
  admin panel supports both too.
- Theme tokens (primary, secondary, success, warning, error, background, surface, text,
  border) for BOTH light and dark live in one place (settings + Ant Design theme tokens),
  never hard-coded in components. Rebranding for another client only changes settings.
- Default LIGHT palette (seed values; editable from store settings):
  - Background: Crisp White `#FFFFFF`
  - Surface / cards: Very Light Cool Gray `#F7F9FC`
  - Primary brand color: Sky Blue `#2B8AE2` (alternative: Sunshine Yellow `#FFC83D`)
  - Secondary / accent for CTAs ("Add to Cart", "Checkout"): Coral Red `#FF5A5F`
    (alternative: Tangerine `#FF7A00`)
  - Text: Navy Blue `#1A2B4C`
  - Why: high energy and gender-neutral; coral/orange CTAs convert well against white
    and blue backgrounds.
- Propose the values I have not given: success, warning, error, border, muted text, and
  the full DARK palette derived from the same brand colors. Check every text/background
  and button-label/button pairs against WCAG AA contrast (flag any that fail, e.g. white
  text on Sunshine Yellow or on Coral) and propose fixes.
- Make it easy to switch primary/accent between the listed alternatives from settings.

## UI style: Claymorphism (customer-facing only)
- Use a Claymorphism style on every screen customers interact with: storefront, product
  listing and product pages, cart, checkout, OTP, customer account, returns, public
  tracking page, content pages, and customer auth screens.
- The admin panel and staff screens (dashboards, fulfillment queues, tables, forms) stay
  in a clean, standard Ant Design style for dense, fast data work. Do NOT apply clay
  styling there.
- Clay look: soft, puffy surfaces with large border radius, a soft outer drop shadow plus
  inner highlight/shade (inset shadows), pastel-tinted surfaces from the brand palette,
  and gentle press/hover animations on buttons and cards.
- Build it as reusable SCSS mixins/tokens (e.g. `clay-surface`, `clay-button`,
  `clay-input`, with elevation levels) layered over Ant Design components, not one-off
  styles per page. Define the dark-theme clay variant too (shadows tuned for dark
  backgrounds).
- Shadows and radii must mirror correctly in RTL, respect `prefers-reduced-motion`, keep
  WCAG AA contrast, and keep inputs/buttons clearly recognizable (clay must not hide
  focus states or make form fields look disabled).
- Show the clay components in Storybook (light/dark, LTR/RTL).

## SCSS conventions
- Use SCSS modules (`*.module.scss`) for component styles and shared partials
  (`_tokens`, `_mixins`, `_breakpoints`, `_clay`) for reusable pieces.
- Colors, fonts, radii and shadows in SCSS must read from CSS custom properties generated
  from the theme tokens in settings (so admin changes and light/dark switching work at
  runtime). No hard-coded hex values in SCSS files.
- Ant Design remains the source of the theme tokens; SCSS consumes them, it does not
  define a second palette. Explain how SCSS, CSS variables and Ant Design's CSS-in-JS
  work together with SSR without style flicker.
- Use logical CSS properties (`margin-inline-start`, `padding-inline`, etc.) so RTL works
  without duplicate styles.

## Typography
- Headings: **Poppins** (geometric sans-serif). Circular, balanced letter shapes feel
  clean, modern and confident.
- Body & UI: **Nunito**. Subtle rounded terminals echo the heading font while staying
  crisp and readable for product descriptions and checkout forms.
- Load fonts with `next/font` (self-hosted, `display: swap`, only the weights we use;
  propose the weights) and expose them as theme tokens (Ant Design `fontFamily` + CSS
  variables), never hard-coded in components.
- Poppins and Nunito do not cover Urdu script. Propose an Urdu font for RTL (e.g. Noto
  Nastaliq Urdu vs Noto Naskh Arabic; Nastaliq needs larger line-height) and switch the
  font stack automatically when the language is Urdu.

## Languages
- English and Urdu, with full RTL support for Urdu (Ant Design direction, layout mirroring,
  fonts, numbers/currency formatting). Default language is English.
- UI strings come from translation files.
- Catalog content is entered in BOTH English and Urdu by the admin/staff who creates or
  edits it: product name, short and full description, SEO title/description, category
  names, attribute names, attribute value labels, and specification values that are text.
  - Admin forms show English and Urdu fields side by side (Urdu inputs in RTL with an
    Urdu font).
  - A product can be saved as a draft with Urdu missing, but it cannot be PUBLISHED
    until all required Urdu fields are filled. Same rule for categories and attributes
    used by published products. Validate this on the API, not only in the form.
  - Admin product list shows a "missing Urdu translation" indicator/filter.
  - Order item snapshots store the name and variant attributes in both languages.
  - Non-text values (SKU, numbers, units, color hex) are not translated.
- SMS/WhatsApp/email templates are also maintained in English and Urdu; the customer's
  preferred language decides which one is sent.
- Language-aware URLs and SEO (hreflang). Propose the i18n library and URL strategy.

## Dynamic catalog (most important requirement)
- Categories are hierarchical (e.g. Clothing > Men > Shirts).
- Admin defines Attributes (e.g. Size, Color, Volume, Bottle Type) with a type
  (select, color swatch, text, number with unit) and their allowed values.
- Attributes are assigned to categories. Each assignment marks the attribute as either:
  - VARIANT attribute: creates separate SKUs, can affect price/stock/images (Size, Color, Volume)
  - SPECIFICATION attribute: descriptive only (Fabric, Fragrance Notes)
- Products have variants. Each variant has SKU, price, compare-at price, stock, images,
  weight, and its combination of variant attribute values.
- Admin can auto-generate variants from selected attribute values (cartesian product),
  then edit or disable individual combinations.
- Storefront filters (size, color, price, volume...) must be generated dynamically from
  attributes, not hard-coded.

## Staff roles and permissions
- SUPER_ADMIN can create, edit, deactivate and assign roles to staff users. Only
  SUPER_ADMIN can manage staff, roles, store settings and view audit logs.
- Use permission-based RBAC (roles are sets of permissions), seeded with these default roles:
  - ADMIN: confirms orders, selects courier, edits and cancels orders, manages catalog,
    inventory adjustments, discounts and coupons, shipping fees, courier city overrides,
    COD blocks, content pages and banners, handles returns, re-deliveries and refunds.
    Shipping fees and COD rules are operational settings ADMIN can edit; brand, theme,
    templates, analytics IDs and integrations stay SUPER_ADMIN only (default, can change).
  - PICKER: picks the products for an order and puts them in a box
  - VERIFIER: checks the picked items against the customer's order
  - PACKER: packages the order and makes it ready for the courier
- A staff user can hold more than one role, but separation of duties applies:
  the same user cannot both pick and verify the same order.
- Deactivated staff lose access immediately (revoke their refresh tokens).

## Fulfillment workflow
- Each fulfillment stage has its own queue screen showing only orders waiting for
  that stage. Staff claim an order from the queue (or ADMIN assigns it), so two people
  never work on the same order at the same time.
- PICKER: sees order items with variant details (SKU, size/color/volume, image,
  quantity), ticks each item as picked, marks the order PICKED.
- VERIFIER: checks each item against the order (per-item checklist; design so barcode/SKU
  scanning can be added later). On mismatch, records a reason and sends the order back
  to PICKING. On success, marks VERIFIED.
- PACKER: records package count, weight and dimensions and submits them; this books the
  shipment with the selected courier (default, can change). The packer then prints the
  courier label, invoice and packing slip, and marks READY_FOR_COURIER. If booking
  fails, the order stays in PACKING and appears in ADMIN's failed bookings list.
- Handover: when the courier rider collects parcels, staff generate a pickup load sheet
  (manifest) per courier and scan/select the parcels on it, which moves them to
  HANDED_TO_COURIER (default, can change). The courier's first tracking update can also
  move it there if staff miss the scan.
- Every stage records who did it and when, and the order detail page shows the full
  fulfillment timeline.
- Propose what happens when a picker finds an item out of stock or damaged (e.g. hold
  for ADMIN decision: edit the order, substitute, or cancel the line with refund).

## Orders and payments
- Cart: guest cart stored in Redis, merged into a persistent cart when the user logs in.
- Checkout supports guest checkout and logged-in checkout.
- Payment methods: ONLINE and COD.
- Online payment gateway (PLACEHOLDER): the gateway will be Rapid Gateway, but its docs
  are not public (login only) and I don't have them yet. Design the online flow against a
  generic PaymentProvider interface (strategy pattern) so the real gateway, or another
  one, can be added later without touching order logic. Implement a mock/sandbox
  provider for development and e2e tests. List the questions I must answer from the
  gateway docs: hosted page vs embedded fields, how payment results are confirmed
  (webhook/callback/verification API), webhook signature verification, sandbox
  credentials and test cards, refund support (full/partial). Do not invent endpoint
  details; the real integration is its own later phase.
- Card data must never touch our servers. Gateway credentials only in env variables.
- Log every gateway request/response (sensitive fields redacted) in a
  payment_transactions table. A scheduled job re-checks orders stuck in PENDING_PAYMENT
  in case a webhook was missed. Webhook handling must be idempotent.
- COD: optional COD fee and max COD order value from settings. Cash is collected by the
  courier, so COD payment status moves to COLLECTED_BY_COURIER and then SETTLED, using
  the courier's payment/settlement status where the API provides it, with a manual
  ADMIN override.
- COD fraud control:
  - Phone OTP verification is required before a COD order is placed. Logged-in customers
    whose phone is already verified skip the OTP unless they use a different phone
    number for the order (default, can change).
  - Rate-limit OTP requests per phone and IP.
  - Track refused/returned COD history per phone number; ADMIN can block a phone number
    from COD or flag it for manual confirmation.
  - Propose other risk signals worth adding.
- Order items snapshot product name, variant attributes, image and price at purchase time.
- Stock reservation during checkout with TTL in Redis; release on timeout or
  cancellation; prevent overselling under concurrent orders. PostgreSQL is the source of
  truth for stock; Redis only holds reservations. Restock on cancellation or on a return
  that passes inspection.
- Server always recalculates totals; never trust prices or discounts sent by the client.
- Failed or abandoned online payment: the customer can retry payment or switch to COD
  (with OTP) from the order page while the stock reservation is still valid; propose the
  payment window and reservation TTL. After it expires the order is cancelled and stock
  is released.
- Order numbers are human-readable and sequential, e.g. ORD-2026-000123 (default, can
  change), separate from the internal ID and the public tracking token.
- Printable invoice and packing slip per order (PDF, English and Urdu).

### Shipping fees and tax
- Shipping fee by city (or city group/zone) with a default fee for all other cities,
  plus an optional free-shipping threshold (default, can change). ADMIN manages these.
- Show the shipping fee at checkout before payment; the server recalculates it.
- Tax/GST is out of scope for now: prices are final prices. Design so tax lines can be
  added later without reworking orders.

### Inventory
- Single warehouse/location (multi-warehouse is out of scope).
- Every stock change is recorded in an inventory movements table: sale, cancellation
  release, return restock, damaged write-off, manual adjustment (with a required reason),
  and order edits. Stock on the variant must always match the sum of movements.
- Low-stock threshold per variant (with a store-wide default), shown on the dashboard.

### Discounts and coupons
- Coupons: percentage, fixed amount, or free shipping; minimum order value; maximum
  discount cap; validity dates; total usage limit and per-customer limit; scope to all
  products, specific categories or specific products; option to exclude sale items;
  restrict to ONLINE or COD.
- Automatic sales via variant compare-at price.
- Define stacking rules (propose a sensible default, e.g. one coupon per order).
- Validate on the server at checkout; snapshot the applied discount on the order and
  per item (needed for partial refunds); record coupon redemptions.

### Order editing and cancellation (ADMIN)
- ADMIN can edit an order's details: customer name, phone, shipping address, items and
  quantities, shipping fee, and discount.
- Every edit recalculates totals on the server, adjusts stock reservations, records the
  change in the status history and the audit log, and re-sends the tracking link if the
  phone changed.
- Propose the edit rules per stage: what can be edited until booking, what requires
  cancelling and rebooking the courier shipment, and what happens to an already paid
  ONLINE order when the total goes up or down.
- ADMIN can cancel an order before HANDED_TO_COURIER (with a reason), which releases stock
  and triggers a refund for paid ONLINE orders.

## Order status lifecycle (propose the final state machine, starting from this)
PENDING_PAYMENT (online) / PENDING_CONFIRMATION (COD)
→ CONFIRMED (ADMIN confirms and selects courier)
→ PICKING → PICKED → VERIFYING → VERIFIED (or back to PICKING on mismatch)
→ PACKING (package details submitted → courier booked → label printed)
→ READY_FOR_COURIER
→ HANDED_TO_COURIER → IN_TRANSIT → OUT_FOR_DELIVERY
→ DELIVERED | DELIVERY_FAILED | RETURNED
CANCELLED is possible before HANDED_TO_COURIER.
Keep order status, payment status, shipment status and return status as separate state
machines, with a status history table (old status, new status, actor, reason, timestamp).

### Failed delivery and re-delivery
- On DELIVERY_FAILED (customer unavailable, wrong address, refused, etc.), ADMIN decides:
  - initiate another delivery attempt (re-attempt with the same booking where the
    courier supports it, or a new booking, optionally after correcting address/phone), or
  - send it back to us (return to origin).
- Record each delivery attempt with its reason. Show attempt count on the order.
  Propose a configurable maximum number of attempts.

### Returns (design the full workflow)
Design your own complete return workflow covering all possibilities, including at least:
- Customer-initiated return request after delivery (within a return window from settings;
  reason, photos, per-item and per-quantity; full or partial return).
- Exchange (different size/color/variant) as well as refund.
- Return to origin (RTO): courier returns an undelivered parcel (refused, failed
  attempts, wrong address).
- Damaged or wrong item delivered, and lost in transit.
- ADMIN approves or rejects return requests; reverse pickup booking via courier where
  supported, or customer drop-off.
- Received-goods inspection: restock (back to sellable stock), or write off as damaged.
- Refunds: full/partial, including shipping fee and COD fee rules. ONLINE orders refund
  through the gateway where supported; COD orders refund manually (bank transfer or
  mobile wallet such as JazzCash/Easypaisa, recorded by ADMIN). Record every refund with
  method, reference and actor. Store credit is a later phase; leave room for it in the
  design but do not build it now.
- How returns affect COD reconciliation and coupon usage.
Propose the return state machine, tables, permissions and customer/admin screens.

## Couriers, SMS and public order tracking
### Couriers (PLACEHOLDERS)
- PostEx and TCS documentation is not public and I don't have it yet. Design both behind a
  CourierProvider interface (strategy pattern) with operations: check serviceable city,
  book shipment, get label, track, cancel, re-attempt delivery, reverse pickup (for
  returns), and COD payment/settlement status where supported.
- Build PostEx and TCS as placeholder providers plus a mock provider for development and
  e2e tests. What I believe so far (unverified, confirm later):
  - PostEx: Merchant Order Integration API (token header auth); endpoints include
    create-order, track-order, get-unbooked-orders, operational cities and merchant
    pickup addresses.
  - TCS: developer portal at developer.tcscourier.com (UAT at uat.tcscourier.com) with
    COD booking, tracking, and cancellation APIs.
- List the questions I need to answer from each courier's docs (webhooks, bulk tracking,
  rate limits, label format, COD settlement API, re-attempt and reverse pickup support).
  Do not invent endpoint details; each real integration is its own later phase.
- If a courier has no webhook, use a BullMQ polling job that tracks all active shipments
  on a schedule (use bulk tracking where available and respect API limits).
- Map each courier's own status codes to our shipment statuses through a mapping table,
  so unknown codes are logged rather than breaking the flow.
- City serviceability: keep each courier's serviceable/blocked cities (synced from the
  courier API where possible, with manual ADMIN override). When confirming an order, ADMIN
  sees for the order's city which couriers serve it and which are blocked, and cannot
  book a courier that is blocked for that city. Checkout warns or blocks if no courier
  serves the city.
- ADMIN selects the courier when confirming the order. Shipment booking happens when the
  packer submits package details, because the courier needs final weight and dimensions
  (default, can change; tell me the trade-offs of booking at confirmation instead).
  Store the courier tracking number, booking response and label on the shipment record.
- ADMIN can change the courier before booking, and cancel or rebook if a booking fails.

### SMS and WhatsApp messaging
- Wrap messaging behind a MessagingProvider/SmsProvider interface. Twilio SMS is the
  primary channel; WhatsApp (propose: Twilio WhatsApp or WhatsApp Business Cloud API) is
  the fallback when SMS fails or can't be delivered. A local SMS gateway can be swapped in
  later without code changes elsewhere.
- Send messages: OTP codes, order confirmation (with our public tracking link), when
  handed to the courier (with courier name and tracking number), out for delivery,
  delivered, delivery failed, cancelled, and return/refund updates. Templates are editable
  in store settings, in English and Urdu.
- Send through a BullMQ queue with retries; log every message (recipient, channel,
  template, status, provider message ID, error, fallback used) in a message_logs table.
  Use delivery status callbacks where available. Normalize phone numbers to E.164 (+92...).
- Messages are transactional and one-way; do not design features that rely on
  customers replying.
- Flag the risks of Twilio SMS delivery and sender ID registration in Pakistan.

### Email
- Wrap email behind an EmailProvider interface (provider is a placeholder; propose
  options). Used for email verification links, password reset, and order/return
  notifications. Sent through a BullMQ queue, logged like messages, templates in English
  and Urdu.

### Public order tracking page
- Each order gets a long random, unguessable public tracking token. The tracking page
  (/track/[token]) is public, SSR, and requires no login.
- Show: order number, status timeline (including fulfillment stages in customer-friendly
  wording), item names/thumbnails, courier name, courier tracking number and a link to
  the courier's tracking page.
- Never show full address, full phone number, email or payment details on this page.
- Also allow lookup by order number + phone number. Rate-limit both lookups.

## Audit logs
- Record every create/update/delete and every important action: catalog and price/stock
  changes, order status changes, order edits, fulfillment steps, courier bookings,
  re-deliveries, returns, payment status changes, refunds, coupon changes, COD blocks,
  staff and role changes, settings changes, logins, failed logins and logouts.
- Each entry: actor (user ID and role, or SYSTEM/WEBHOOK/JOB for automated actions),
  action, entity type, entity ID, before/after values (diff), IP address, user agent,
  request ID, timestamp.
- Capture it centrally (e.g. TypeORM subscriber + NestJS interceptor) so developers
  can't forget to log a change. Redact passwords, tokens, OTPs and secrets.
- Append-only: no update or delete through the app, and enforce it at the database level
  as well (restricted DB privileges or a trigger).
- Only SUPER_ADMIN can view audit logs: filter by user, entity, action and date range,
  view the before/after diff, export to CSV.
- Plan for growth (indexes, monthly partitioning or a retention/archive policy).

## Images
- Accept only JPEG, PNG and WebP; check the real file type (magic bytes), not just the
  extension; enforce a max upload size and max dimensions.
- Process uploads in a BullMQ job with sharp: auto-rotate, strip EXIF/metadata, never
  upscale, and generate fixed sizes in WebP (with a JPEG fallback):
  - thumbnail: ~150px (smallest; cart, order items, admin tables)
  - small: ~400px (product cards and listings)
  - medium: ~800px (product page)
  - large: ~1600px (zoom/lightbox)
  Propose the exact sizes and quality settings.
- Generate a tiny blur placeholder for each image.
- Store all sizes in S3-compatible storage with long-lived immutable cache headers.
  Save width, height and the URL of each size in the image record. Delete all sizes
  when an image is removed.
- Frontend: use next/image with a custom loader that picks our pre-generated sizes
  (don't make Next.js re-optimize them), proper `sizes` attributes, lazy loading below
  the fold, and priority loading for the main product image.

## Users and auth
- Roles: SUPER_ADMIN, staff roles above, CUSTOMER.
- Customers can sign up and log in with email or phone number:
  - Email + password, with an email verification link (expiring, single-use).
  - Phone number with OTP (expiring, single-use, limited attempts).
  - A customer can have both, verified independently. Propose how accounts are linked and
    how guest orders are attached to an account later (by verified phone/email).
- Password reset via email link or phone OTP.
- JWT access token + refresh token with rotation; refresh tokens tracked in Redis.
- Customer accounts: addresses, order history, order tracking, return requests.
- Rate limiting and lockout on repeated failed logins and OTP attempts.

## Admin panel
- Dashboard: orders by status, revenue, low stock, orders stuck in a stage too long,
  failed deliveries, pending returns
- CRUD: categories, attributes and values, products and variants, images, coupons,
  shipping fees, content pages and homepage banners
- Bulk product import/export via CSV (products, variants, prices, stock, English and Urdu
  fields), with a validation preview and per-row errors before anything is saved
- Inventory: stock levels, movement history, manual adjustments with reason
- Order management: confirm, select courier (with city serviceability shown), edit,
  cancel, re-attempt delivery, view full timeline
- Fulfillment queues for PICKER, VERIFIER, PACKER
- Shipments: booking status, labels, courier tracking, failed bookings, failed deliveries
- Returns: requests, approvals, reverse pickups, inspection, refunds, exchanges
- COD reconciliation: delivered COD orders vs collected vs settled
- COD risk: blocked/flagged phone numbers
- SUPER_ADMIN only: staff and roles, store settings, theme colors, message/email
  templates, analytics IDs, audit logs
- Menus and pages are shown according to the user's permissions, and the API enforces
  the same permissions (never rely on hiding UI alone).

## Marketing and analytics
- Google Analytics 4 and Meta Pixel, with IDs set in store settings (disabled when empty).
- Track standard e-commerce events: page_view, view_item_list, view_item, search,
  add_to_cart, remove_from_cart, begin_checkout, add_payment_info, purchase (and the
  Meta equivalents: ViewContent, AddToCart, InitiateCheckout, Purchase).
- Fire purchase only once per order (deduplicate). Propose whether to add the server-side
  Meta Conversions API / GA4 Measurement Protocol.
- No analytics scripts on admin pages.

## Redis and background jobs
Catalog caching with invalidation, carts, stock reservations, refresh tokens, OTPs, rate
limiting, and BullMQ queues for: SMS/WhatsApp sending, email sending, image processing,
courier tracking polling, courier city sync, pending payment checks, reservation expiry.

## Frontend requirements
- SSR/ISR for product, category and public tracking pages; SEO meta tags and
  structured data for product pages; sitemap.xml and robots.txt
- Ant Design working correctly with SSR (no style flicker), including dark theme and RTL
- Redux Toolkit set up correctly for SSR (per-request store, hydration)
- Formik + Yup for all forms, with validation rules matching backend DTOs (shared
  constants from packages/shared)
- Admin panel as a protected section of the same Next.js app
- Storybook for all reusable components (light/dark, English/Urdu RTL)
- Product search (works for English and Urdu; propose Postgres full-text search vs a
  search engine) and sorting (newest, price low/high, best-selling)
- Content pages managed from admin in English and Urdu: homepage banners, About, FAQ,
  Contact, Shipping policy, Return policy, Privacy policy, Terms

## Non-functional requirements
- TypeORM migrations only (synchronize disabled), seed scripts with sample clothing AND
  perfume data (in English and Urdu) to prove the catalog is generic, plus a seeded
  SUPER_ADMIN
- class-validator DTOs, global exception filter, consistent API response format
- Swagger/OpenAPI docs for every endpoint
- All third-party credentials (payment, couriers, Twilio, WhatsApp, email, storage,
  Sentry) in env variables, with sandbox/UAT and production configs
- Money stored as integer minor units or `numeric`, never floating point
- Structured logging with request IDs; Sentry for error reporting
- Unit tests for services; API e2e tests; Playwright e2e tests for checkout (ONLINE with
  mock gateway and COD with OTP), the full fulfillment flow, re-delivery and returns
- Deployment: Dockerfiles for api and web; propose a hosting setup. CI with GitHub
  Actions (lint, type-check, unit tests, build, e2e, migration check). Health check
  endpoints, daily automated database backups with a tested restore procedure.
- Scale assumption (default, can change): up to ~5,000 variants and ~500 orders/day per
  store. Size indexes, caching, polling and audit log partitioning for this.
- Privacy: customers can delete their account; personal data is anonymized while
  order, payment and audit records are kept for accounting.

## Out of scope (do not design these now)
Product reviews and ratings, wishlist, loyalty points, store credit/wallet (later phase),
multi-currency, multi-warehouse, tax/GST calculation, abandoned-cart reminders,
marketplace/multi-vendor, 2FA for staff, and features that rely on customers replying
to SMS/WhatsApp. You may list them in the docs as possible future phases.

## What I want from you now
1. Ask me any clarifying questions that would change the design. Write the documents
   below now anyway: mark every assumption clearly, and list open questions (including
   the ones for the payment gateway and couriers) in docs/09-risks-and-decisions.md.
   Also list there every item marked "(default, can change)" in this prompt, so I can
   confirm or change each one.
2. An entity relationship design (all tables, key columns, relations, indexes).
3. State machines for order, payment, fulfillment, shipment and return statuses, for
   both ONLINE and COD.
4. A permission matrix: which role can do what.
5. A list of API modules and endpoints.
6. Folder structure for the monorepo (apps/api, apps/web, packages/shared).
7. A phased implementation plan, where each phase is small enough to build and test
   on its own. Payment gateway, PostEx and TCS real integrations are separate later
   phases that wait on their docs.
8. Risks and remaining decisions I need to make (e.g. App Router vs Pages Router).

Write this as separate files in a docs/ folder instead of one large file:
- docs/README.md (index and summary, linking to the others)
- docs/01-architecture.md (overview, monorepo, tech choices)
- docs/02-data-model.md (ERD and tables)
- docs/03-state-machines.md
- docs/04-permissions.md
- docs/05-api.md
- docs/06-folder-structure.md
- docs/07-integrations.md (payment, couriers, messaging, email, analytics, Sentry)
- docs/08-implementation-plan.md
- docs/09-risks-and-decisions.md
Split or add files if a section gets too long.

9. After I approve the docs, create a CLAUDE.md in the repo root containing the project
   overview, tech stack, folder structure, coding conventions, and the non-negotiable
   rules from this prompt (migrations only, never trust client prices or discounts, card
   data never touches our servers, single store/no tenant IDs, audit logs are
   append-only, API enforces permissions, Asia/Karachi timezone, no hard-coded theme
   colors or UI strings, etc.). Keep it concise and point to docs/ for detailed design.
   - Target under ~200 lines. If it grows beyond that, keep only the overview and the
     non-negotiable rules in CLAUDE.md and move the detailed guidance into separate
     files under docs/conventions/ (e.g. backend.md, frontend.md, database.md,
     testing.md, integrations.md, i18n-and-theming.md).
   - In CLAUDE.md, list each of those files as a plain markdown link with one line
     saying when to read it (e.g. "Read docs/conventions/database.md before writing a
     migration"). Do NOT use @-imports for them: imported files load into every
     session and defeat the purpose of splitting.
   - The non-negotiable rules always stay in CLAUDE.md itself, never only in a linked
     file.
