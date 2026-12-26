# 09 · Risks, open questions and decisions

> **Status: approved on 2026-12-19.** Every open question, default, assumption and
> decision below was accepted with its recommended option. To change one later, edit the
> row here and the design doc it points to, and note the change in the commit message.

How this file was used: questions in §1, defaults in §2, assumptions in §3 and decisions
in §4 were each answered or accepted with the recommended option.

## 1. Clarifying questions (answers could change the design)

| # | Question | Why it matters | Answer |
|---|---|---|---|
| Q1 | Do you want Light/Dark only, or also "follow system"? | "System" needs a client-side guess before paint (small flicker risk). | ✅ **Accepted (default)**: Light/Dark only, default Light |
| Q2 | Should ONLINE orders also require phone OTP? | Fraud vs friction. | ✅ **Decided: yes**, OTP for every order (logged-in verified phone skips it) |
| Q3 | Return window and non-returnable categories (e.g. opened perfumes, innerwear)? | Eligibility rules. | ✅ **Decided**: items broken/used by the customer can't be returned (rejected at inspection); ADMIN marks non-returnable categories in the category form (product override). Window 7 days, editable |
| Q4 | Who pays for reverse pickup and for RTO shipping? | Refund maths. | ✅ **Decided: the store pays** courier costs for reverse pickups and RTO; never deducted from refunds. Original shipping fee is **not** refunded on change-of-mind returns (accepted default) |
| Q5 | Is the COD fee refundable in any case? | Refund maths. | ✅ **Accepted (default)**: Only for our-fault cases |
| Q6 | Do you need the physical "on-shelf" stock separately from sellable stock in admin? | Inventory screens. | ✅ **Accepted (default)**: Yes: sellable stock + committed (computed) |
| Q7 | Should customers be able to cancel after confirmation? | Order rules. | ✅ **Accepted (default)**: Only before confirmation |
| Q8 | Price display in Urdu: `1,250 روپے`, `روپے 1,250` or `Rs 1,250`? Western or Urdu digits? | Formatting helper. | ✅ **Decided: Western digits.** Currency format accepted: en `Rs 1,250`, ur `1,250 روپے` |
| Q9 | Will you sell to customers outside Pakistan? | Phone validation, couriers, currency. | ✅ **Accepted (default)**: Pakistan only, PKR only |
| Q10 | Do you need product-level SEO slugs in Urdu? | URL strategy. | ✅ **Accepted (default)**: One ASCII slug for both languages |
| Q11 | Is there a requirement to keep data in Pakistan or a specific region? | Hosting region. | ✅ **Accepted (default)**: No residency requirement; host in AWS `me-central-1` (UAE) |
| Q12 | Expected launch traffic peaks (sales events)? | Caching, scaling. | ✅ **Accepted (default)**: 5–10× normal for short peaks |
| Q13 | Should a refund above a certain amount need a second person to approve? | Separation of duties. | ✅ **Accepted (default)**: Off |
| Q14 | Will warehouse staff use phones/tablets or desktops for queues? | Queue UI layout, scanning later. | ✅ **Accepted (default)**: Tablet-first responsive admin queues |
| Q15 | Audit log retention period? | Partition/archive policy. | ✅ **Accepted (default)**: 24 months online, then archived |
| Q16 | Which email provider (or existing account)? | Integration phase. | ✅ **Accepted (default)**: Amazon SES (hosting on AWS) |

## 2. Defaults to confirm (items marked "default, can change" in the brief)

| # | Default | Where designed | Status |
|---|---|---|---|
| D1 | Shipping fees and COD rules editable by ADMIN; brand, theme, templates, analytics IDs and integrations SUPER_ADMIN only | [04](04-permissions.md) | ✅ Accepted |
| D2 | Packer's package submission **books the shipment** with the courier ADMIN selected | [11 §5](11-workflows.md#5-fulfillment) | ✅ Accepted |
| D3 | Manifest handover moves parcels to HANDED_TO_COURIER (courier's first scan also can) | [03](03-state-machines.md), [11](11-workflows.md) | ✅ Accepted |
| D4 | Logged-in customers with a verified phone skip the checkout OTP (now ONLINE and COD) unless the order uses a different phone | [11 §1](11-workflows.md#1-checkout) | ✅ Accepted |
| D5 | Shipping fee by city/zone, default fee for other cities, optional free-shipping threshold | [02 §7](02-data-model.md#7-geography-shipping-and-couriers) | ✅ Accepted |
| D6 | Booking at packing rather than at confirmation (trade-offs table in [11 §4](11-workflows.md#4-order-confirmation-admin)) — recommendation: keep at packing | [11 §4](11-workflows.md#4-order-confirmation-admin) | ✅ Accepted |
| D7 | Order number format `ORD-2026-000123`, sequential per year, resets each January (Karachi time) | [02 §9](02-data-model.md#9-orders) | ✅ Accepted |
| D8 | Scale: up to ~5,000 variants and ~500 orders/day | [01](01-architecture.md) | ✅ Accepted |

## 3. Assumptions I made (marked [ASSUMPTION] in the docs)

All assumptions A1–A23 are ✅ **accepted**. A24 onwards were added while building.

| # | Assumption | Doc |
|---|---|---|
| A1 | Money as integer minor units (`bigint`) | 02 |
| A2 | Bilingual text as paired `_en`/`_ur` columns (third language later = migration) | 02 |
| A3 | Separate `customers` and `staff_users` tables and token audiences | 01, 02 |
| A4 | Stock reserved at **place order** (decrement + `SALE` movement), not at cart; Redis holds the reservation expiry | 11 §2 |
| A5 | Online payment window 30 min; retries don't extend it | 11 §2 |
| A6 | Unconfirmed COD orders auto-cancel after 72 h | 11 §2 |
| A7 | Late payment after expiry: restore if stock available, else auto-refund | 03 §2 |
| A8 | Customer self-cancel only before confirmation | 03 |
| A9 | Queue convention: CONFIRMED = waiting for picking, `-ING` = claimed; mismatch sends the order to PICKING with a task for the original picker (refinement of your lifecycle; also added ON_HOLD, RETURNING, LOST) | 03 |
| A10 | Claims don't expire automatically; SLA alerts + ADMIN reassignment | 03 |
| A11 | Paid ONLINE order total increases → default "collect difference on delivery" | 11 §6 |
| A12 | Max delivery attempts 3 | 11 §7 |
| A13 | Coupon usage restored only for cancellations/RTO before delivery | 11 §8 |
| A14 | Free-shipping threshold not clawed back on partial returns | 11 §8 |
| A15 | Return evidence: up to 5 photos, private bucket; inspection photos required when rejecting a broken/used item | 11 §8 |
| A16 | Verifying an identifier already on another account is refused; merging later | 11 §10 |
| A17 | Image limits: 10 MB, 6000 px max, 600 px min long side, product photos at least 480 px wide; renditions 160/480/960/1600 | 07 §5 |
| A18 | Courier polling every 30 min with back-off | 07 §2 |
| A19 | PDFs rendered with headless Chromium (correct Urdu shaping) | 01 |
| A20 | Swagger UI public in non-production, SUPER_ADMIN-only in production | 01 |
| A21 | Refresh token lifetime: 30 days customers, 12 h staff | 01 |
| A22 | Sentry trace sampling 10 % | 07 |
| A23 | Guest order page access via an order-access cookie for 30 days, otherwise tracking token | 04 |
| A24 | Free-shipping threshold is compared with the items after the discount; a coupon's minimum with the whole cart before it | 11 §11–12 |
| A25 | One coupon per order; percentages round down, once per order | 11 §12 |
| A26 | Cart limits: 10 units of a variant, 50 variants; a guest cart lasts 30 days after its last use | 11 §11 |
| A27 | A proved phone number is good for 30 minutes, for any number of quotes and orders from that page | 01 §5 |
| A28 | Risk weights and the review threshold (50): one strong reason, or two or three weak ones, ask for a review. Never an automatic refusal | 11 §3 |
| A29 | A first order above Rs 15,000 (setting) counts as a risk signal | 11 §3 |
| A30 | A guest who proves the number of an existing account gets the order put into that account | 11 §1 |
| A31 | A paid order a customer cancels keeps the payment status PAID until its refund is recorded | 03 §1 |
| A32 | If the gateway is unreachable, an unpaid order's expiry waits at most 15 more minutes | 11 §2 |
| A33 | A staff override `ALLOW` for a courier and city includes cash on delivery; a city the courier never listed is not served | 02 §7, 11 §4 |
| A34 | "Not reached on the confirmation call" weighs 30: with one more signal a COD order needs a review | 11 §3 |
| A35 | Edits keep the price a line was sold at and the COD fee charged; new lines take today's price; the delivery fee follows the city unless staff set it | 11 §6 |
| A36 | A paid order that costs more after an edit has its rest collected on delivery; a payment link waits for a gateway with links (L1) | 11 §6 |
| A37 | Staff send the tracking link again at most once a minute per order, outside the customer's code limits | 05 |

## 4. Decisions to make

### R1. App Router vs Pages Router
| | App Router (recommended) | Pages Router |
|---|---|---|
| SSR/ISR, streaming | Native, per-segment caching, `revalidateTag` | `getServerSideProps`/ISR, page-level only |
| i18n | `next-intl` designed for it | Built-in i18n routing (simpler) |
| Ant Design SSR | `@ant-design/nextjs-registry` (official) | Older, well-known `_document` extraction |
| Redux SSR | Per-request store in a client provider; server components fetch data directly | `next-redux-wrapper` pattern |
| Formik | Client components only (fine) | Same |
| Risk | Newer patterns; some libraries need `"use client"` wrappers | Maintenance mode in the long run |

**Recommendation: App Router.** ✅ **Accepted.**

### R2. Search engine
Postgres FTS + trigram now, behind a `SearchService` interface; Meilisearch later only if
needed ([01 §8](01-architecture.md#8-search)). ✅ **Accepted.**

### R3. Urdu font — ✅ decided
**Noto Nastaliq Urdu everywhere** (storefront, admin, emails, PDFs), with the layout
adjustments in [10 §3](10-theme-i18n-ui.md#3-typography). Naskh is not used.
([10 §3](10-theme-i18n-ui.md#3-typography)).

### R4. CTA colour fix
A) `#D9363C` background + white label (recommended) · B) `#FF5A5F` + navy label
([10 §2](10-theme-i18n-ui.md#2-palette-and-wcag-aa-check)). ✅ **Accepted: A.**

### R5. Primary and accent
Sky Blue + Coral (seeded) vs Sunshine Yellow / Tangerine (presets available). ✅ **Accepted: Sky Blue + Coral.**

### R6. WhatsApp provider
Twilio WhatsApp first (recommended, one vendor) vs WhatsApp Business Cloud API (cheaper,
second integration). ✅ **Accepted: Twilio WhatsApp.**

### R7. Server-side analytics
Add Meta Conversions API + GA4 Measurement Protocol for `purchase` (recommended, Phase 21). ✅ **Accepted.**

### R8. Hosting
VM(s) + Docker Compose + managed Postgres/Redis (recommended for this scale) vs managed
containers (ECS/App Platform). Region: AWS `me-central-1` (UAE) or `ap-south-1` (Mumbai).
✅ **Accepted: VMs + Docker Compose + managed Postgres/Redis on AWS `me-central-1` (UAE).**

### R9. Email provider
Amazon SES (on AWS) vs Postmark/Resend. ✅ **Accepted: Amazon SES.**

## 5. Open questions for vendors

### Rapid Gateway (payment)
1. Hosted page, embedded fields, or both? Supported methods (cards, wallets, Raast)?
2. Authoritative result: webhook/IPN, signed browser callback, or verify API?
3. Webhook signature scheme, timestamp tolerance, IP allowlist, retry policy.
4. Unique event IDs and ordering guarantees.
5. Session lifetime / expiry and whether we can set it.
6. Amount format, currency, merchant reference length; echo of our order number.
7. Idempotency keys on create/refund.
8. Sandbox URL, credentials, test cards (success, decline, 3-DS, timeout), webhook simulation.
9. Refunds: full/partial/multiple partials, sync/async, time limits, refund webhooks.
10. Auth/capture separation.
11. Payment links for balances.
12. Settlement reports, fees, chargebacks.
13. Rate limits, timeouts, IP allowlisting of our servers.
14. PCI scope (SAQ A eligibility).

### PostEx and TCS (ask each)
1. Auth method/lifetime; UAT/sandbox credentials and base URLs.
2. Booking fields: address format, city codes, weight/dimensions, multi-package, declared value, COD limits, pickup address codes.
3. Label format and size; bulk printing.
4. Booking update vs cancel-only; cut-off status; cancellation charges.
5. Webhooks (payload, signature, retries)? Bulk tracking and batch size?
6. Full status-code and failure-reason list.
7. Rate limits and recommended polling frequency.
8. Re-attempt via API (with address/phone change)? Auto-RTO after how many attempts?
9. RTO request via API; RTO statuses and charges.
10. Reverse pickup support and billing.
11. COD payment status per shipment; settlement report API/format/frequency; fee deductions.
12. Serviceable cities API with COD availability; city master codes.
13. Pickup scheduling / load sheet API.
14. Lost/damaged claims process.

## 6. Risks

| # | Risk | Impact | Mitigation |
|---|---|---|---|
| K1 | Payment gateway docs unavailable or the gateway lacks webhooks/refunds | Launch delay for ONLINE; manual refunds | Interface + mock now; COD-only launch possible; manual refund path already designed |
| K2 | Courier APIs lack re-attempt/RTO/reverse pickup/settlement endpoints | More manual work | `capabilities` flags drive UI to manual steps; manual COD settlement entry |
| K3 | Courier status codes change or are undocumented | Orders stuck in wrong status | Mapping table, unmapped-status log + alerts, manual status override for ADMIN |
| K4 | Twilio SMS deliverability/sender ID in Pakistan; cost of Urdu (Unicode) SMS | OTPs fail → lost COD orders | WhatsApp fallback, delivery-rate monitoring, pluggable local gateway, short Urdu templates |
| K5 | COD fraud and refusals | Shipping losses | OTP, risk profiles, flags/blocks, manual review, risk signals |
| K6 | Urdu rendering (Nastaliq everywhere, including dense admin tables and inputs) | Broken text, clipped glyphs, taller admin rows | Chromium PDFs, tuned line-heights/control heights, "Nastaliq stress" Storybook stories with screenshot tests |
| K7 | Ant Design CSS-in-JS + SCSS + RTL + dark under SSR | Flicker, specificity fights | Registry, cssVar mode, server-known theme/locale, Playwright screenshot tests |
| K8 | Claymorphism hurting accessibility/readability | Lower conversion, a11y issues | Contrast-checked tokens, visible input borders and focus rings, reduced-motion support, axe tests |
| K9 | Redis data loss (carts, reservations, OTPs) | Lost guest carts; reservations re-derived from PG | Managed Redis with AOF; PG is source of truth for stock; sweeper job on PG |
| K10 | Stock drift between ledger and variant stock | Overselling or phantom stock | Single writer service, conditional updates, nightly reconciliation alert |
| K11 | Scope size | Long time to first launch | Milestones; a COD-only launch after Milestone D is viable |
| K12 | Audit logs vs privacy deletion | Conflict with append-only | Customer PII masked at write time in audit diffs |
| K13 | Paired `_en/_ur` columns | Adding a 3rd language is a migration | Accepted trade-off; translation-table migration path documented |
| K14 | Order editing after booking with couriers that can't update bookings | Rebooking churn, label reprints | Edit rules per stage; booking at packing |
