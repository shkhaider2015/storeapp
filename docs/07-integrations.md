# 07 · Integrations

Every external system sits behind an interface (strategy pattern) with a **mock
implementation** used in development and e2e tests. Real providers are selected by env
var. No endpoint details are invented for providers whose docs we don't have.

| Integration | Interface | Implementations now | Real integration |
|---|---|---|---|
| Online payments | `PaymentProvider` | `MockPaymentProvider`, `RapidPaymentProvider` (stub throwing `NOT_CONFIGURED`) | Later phase, needs Rapid docs |
| Couriers | `CourierProvider` | `MockCourierProvider`, `PostExProvider` stub, `TcsProvider` stub | Later phases, need docs |
| SMS / WhatsApp | `MessagingProvider` | Mock, `MailboxMessagingProvider` (dev), Twilio (SMS + WhatsApp) | In main plan (public docs) |
| Email | `EmailProvider` | `SmtpEmailProvider` (Mailpit in dev), `SesEmailProvider`, `MockEmailProvider` | In main plan |
| Storage | `StorageService` | S3-compatible client (SeaweedFS in dev) | In main plan |
| Analytics | client scripts + optional server events | GA4, Meta Pixel | In main plan |
| Errors | Sentry SDKs | — | In main plan |

---

## 1. Payment gateway (Rapid Gateway — placeholder)

### Interface

`PaymentProvider` (`apps/api/src/modules/payments/providers/payment-provider.interface.ts`,
built in Phase 11). Amounts are paisa.

| Member | Purpose |
|---|---|
| `createPayment({reference, orderNumber, amount, currency, locale, returnUrl})` | Returns `{providerPaymentId, redirectUrl}` (hosted page). `reference` is our payment id |
| `verifyPayment(providerPaymentId)` | Server-to-server check → `PENDING / SUCCEEDED / FAILED / CANCELLED / EXPIRED` with amount and currency. The only thing that makes a payment count |
| `parseWebhook(headers, rawBody)` | `{eventId, providerPaymentId, status}`, or null when the signature is missing or wrong |
| `refund({providerPaymentId, amount, currency, idempotencyKey})` | Full or partial refund (used from the refunds phase on) |
| `getRefundStatus(refundId)` | If refunds are asynchronous |
| `capabilities` | `{ hostedPage, embeddedFields, webhooks, partialRefunds, paymentLinks }` |
| `configured` | False without credentials: paying online is then not offered |

`PAYMENT_PROVIDER` chooses the implementation:

- `mock` (default in development and tests, refused in production): a pretend gateway kept in
  Redis. Its page, `/api/v1/mock-gateway/:id`, has the links "Pay", "Decline the card" and
  "Cancel and go back", and it sends a signed webhook like a real one.
- `rapid` (default elsewhere): not built until phase L1. It reports itself as not configured,
  so checkout offers cash on delivery only.

### Flow (independent of gateway specifics)

```mermaid
sequenceDiagram
  participant C as Customer browser
  participant W as Web
  participant A as API
  participant G as Gateway
  C->>W: Place order (ONLINE)
  W->>A: POST /store/checkout/orders
  A->>A: create order, reserve stock, payment attempt CREATED
  A->>G: createPayment
  G-->>A: redirectUrl, providerPaymentId (logged)
  A-->>C: redirect to hosted page
  C->>G: pays (card data only at gateway)
  G-->>A: webhook (signed) → webhook_events dedupe → queue
  A->>G: verifyPayment
  A->>A: attempt SUCCEEDED, order PENDING_CONFIRMATION
  G-->>C: redirect to /{locale}/checkout/return?order=…
  C->>A: page polls POST /store/orders/:n/payments/verify
  A->>G: verifyPayment (at most once per 3 s)
  C->>W: order page once the result is known
```

- **Card data never touches our servers**: hosted page or gateway-hosted fields only.
- Credentials (merchant ID, keys, webhook secret) only in env; sandbox and production sets.
- Every request/response logged in `payment_transactions` with redaction.
- Idempotent webhook handling: insert into `webhook_events (source, event_id)` first;
  duplicate → 200 and stop. Processing is idempotent too (transition guard: already
  SUCCEEDED → no-op).
- Missed webhooks: job every 5 min verifies attempts PENDING for > 10 min; one final
  verify before expiry cancels an order. If the gateway doesn't answer, expiry waits up to 15
  minutes more, then cancels: a payment found later is a
  [late payment](03-state-machines.md#late-payments).

### Questions to answer from the Rapid Gateway docs
1. Hosted payment page, embedded/iframe fields, or both? Which methods: cards, wallets
   (JazzCash/Easypaisa), bank accounts, Raast?
2. How is the result confirmed: webhook/IPN, browser callback, verification API? Which is
   authoritative? Is the browser callback signed?
3. Webhook signature scheme (HMAC algorithm, header name, timestamp tolerance, IP
   allowlist?) and retry policy (how often, for how long).
4. Unique event ID in webhooks (for dedupe)? Are events ordered?
5. Payment session lifetime / expiry; can we set it?
6. Amount format (minor units?), currency, max length of order reference; can we pass our
   order number and get it back?
7. Idempotency support on create/refund requests.
8. Sandbox base URL, credentials, test cards (success, decline, 3-D Secure challenge,
   timeout) and how to simulate webhooks.
9. Refunds: supported? Full and partial? Multiple partials? Synchronous or async? Time
   limits after capture? Refund webhooks?
10. Authorization vs capture (do we need a separate capture call)?
11. Payment links / pay-by-link for collecting a balance after an order edit?
12. Settlement reports API and fees; chargeback notifications.
13. Rate limits, timeouts, required TLS/IP allowlisting for our servers.
14. PCI scope statement for the hosted option (SAQ A eligibility).

---

## 2. Couriers (PostEx, TCS — placeholders)

### Interface (design-level)

| Operation | Notes |
|---|---|
| `listServiceableCities()` | For coverage sync (COD availability per city if provided) |
| `checkServiceable(city)` | Live check when the list API doesn't exist |
| `bookShipment(order, packages, codAmount)` | Returns tracking number, courier reference, raw response |
| `getLabel(trackingNumber)` | PDF/ZPL/URL — format unknown |
| `track(trackingNumbers[])` | Bulk if supported, else one by one with rate limiting |
| `cancelShipment(trackingNumber)` | Before pickup |
| `requestReattempt(trackingNumber, changes?)` | If supported |
| `requestReturnToOrigin(trackingNumber)` | If supported |
| `bookReversePickup(returnRequest)` | If supported |
| `getCodStatus(trackingNumbers[])` / `getSettlements(dateRange)` | If supported |
| `parseWebhook(headers, body)` | If the courier pushes updates |
| `capabilities` | Drives UI (e.g. hide "re-attempt via API" if unsupported → manual instructions) |

**Built in Phase 12** (`modules/couriers`): `CourierProvider` with `code`, `configured`,
`capabilities` (the list above plus `bookingUpdate`: change a booking instead of booking again)
and `listServiceableCities()`; Phase 13 added `bookShipment`, `getLabel`, `cancelShipment` and
`updateBooking`; tracking and the rest come with Phases 14–17. A provider throws
`CourierRejectedError` when the courier says no (final, its words are shown to staff) and any
other error when it cannot be reached (tried again). Every booking carries our shipment id as
`reference`, the same on each retry, so that a booking whose answer got lost is not made twice:
each real provider must use it that way. `MockCourierProvider`
serves the seeded cities with cash on delivery (tests set `cities`, `rejects` or `unreachable`); it exists
with `MOCK_COURIER` (default on in development and tests, refused in production).
`PostExCourierProvider` and `TcsCourierProvider` are stubs that answer "not configured": nothing
about their APIs is assumed. Business code asks `CouriersService` (`options`,
`assertServiceable`), never a provider.

### What we believe (unverified)
- **PostEx**: Merchant Order Integration API, token header auth; endpoints include
  create-order, track-order, get-unbooked-orders, operational cities, merchant pickup
  addresses.
- **TCS**: developer portal developer.tcscourier.com (UAT uat.tcscourier.com) with COD
  booking, tracking and cancellation APIs.

### Tracking strategy
- Webhook if available; otherwise BullMQ polling every 30 min for shipments in active
  statuses (`HANDED_OVER` … `OUT_FOR_DELIVERY`, `RTO_IN_TRANSIT`), using bulk tracking when
  available and a per-courier rate limiter. `next_poll_at` backs off for shipments
  without changes (e.g. 30 min → 2 h for parcels idle > 2 days).
- `READY_FOR_COURIER` shipments are polled too (every 2 h) so the courier's first scan can
  move them to HANDED_TO_COURIER if staff missed the manifest.
- Status mapping via `courier_status_mappings`; unknown codes logged in
  `courier_unmapped_statuses`, never break the flow.

### Questions to answer from each courier's docs (PostEx and TCS)
1. Authentication (token lifetime/refresh), sandbox/UAT credentials, base URLs.
2. Booking request fields: required address format, city codes vs names, weight unit,
   dimensions, multiple packages per booking, declared value, COD amount limits,
   product description length, pickup address/branch codes.
3. Label: format (PDF/ZPL/URL), size (A4/A6/thermal 4×6), bulk label printing.
4. Can a booking be **updated** (address, phone, COD amount) or only cancelled? Until which
   status? Charges for cancellations?
5. Tracking: webhooks? payload, signature, retry. Bulk tracking endpoint and batch size.
6. Full list of status codes and failure reason codes (for the mapping table).
7. Rate limits and recommended polling frequency.
8. Re-attempt delivery via API? With changed address/phone? Max attempts before auto-RTO?
9. Return to origin: request via API? Status codes for RTO? RTO charges?
10. Reverse pickup (customer returns) support and how it's billed.
11. COD: payment/remittance status per shipment API? Settlement report API, frequency,
    format; how courier charges are deducted.
12. Serviceable cities API (with COD availability), city master codes, update frequency.
13. Pickup scheduling / load sheet (manifest) API, or do they generate their own?
14. Lost/damaged claims process and API.

---

## 3. SMS and WhatsApp

Built in Phase 9 (`modules/messaging`).

- `MessagingProvider`: `send(message)` → `{providerMessageId}`, `parseStatusCallback()` and
  `capabilities` (`sms`, `whatsapp`, `deliveryReports`). `send` throws `MessageRejectedError`
  when trying again is pointless; anything else is retried.
- `MESSAGING_PROVIDER` picks **`twilio`** (default outside development and tests),
  **`mailbox`** (development: texts and codes appear in Mailpit, nothing is sent) or
  **`mock`** (tests). Twilio without credentials reports "not configured": the app boots, and
  asking for a code answers 503 `NOT_CONFIGURED`.
- **Primary: Twilio SMS. Fallback: Twilio WhatsApp** (same account, same callbacks). The
  WhatsApp Business Cloud API stays a cheaper later option behind the same interface.
- `MessagingService.send()` writes a `message_logs` row and a queue job. The worker renders
  the template in the message's language, sends it (3 tries, exponential backoff) and
  records the outcome. Placeholder values travel only in the job: codes and links are never
  in the database or the logs. A code that waited past its 5 minutes is not sent.
- **Fallback**: the SMS fails, is reported `FAILED`/`UNDELIVERED`, or is not `DELIVERED` within
  2 min for codes (10 min for others) → one WhatsApp message, linked by `fallback_of_id`. None
  for a number that is itself wrong, once the code was used or replaced, without an active
  WhatsApp template, or while WhatsApp is not configured.
- WhatsApp business-initiated messages require **pre-approved templates** per language, and
  WhatsApp sends its own approved text. `message_templates.provider_template_ref` holds the
  Content SID (`HX…`); our copy of the text is only for the log. The seed leaves it empty, so
  it must be filled in before launch.
- **Delivery reports**: `POST /webhooks/twilio/status` checks `X-Twilio-Signature` against the
  callback URL (`TWILIO_STATUS_CALLBACK_URL`, or `WEB_BASE_URL` + the path when that is
  https), then applies each report once (`webhook_events`). Without a public https address
  there are no reports, and an SMS the provider accepted counts as good.
- Phone normalization: E.164 `+92…` with `toPkMobile()` (`@storeapp/shared/phone`); only
  Pakistani mobile numbers are accepted.
- Transactional and one-way only; no features rely on replies.
- Language: customer's `preferred_locale` (order `locale` for guests); the page's language
  for codes. Urdu SMS uses Unicode encoding → **70 characters per segment** instead of 160,
  so Urdu messages cost ~2–3× more; the template preview shows the number of SMS.

### Risks: Twilio SMS in Pakistan (verify before launch)
- **Sender ID**: alphanumeric sender IDs to Pakistani networks may require
  pre-registration and may be overwritten or filtered; check Twilio's current Pakistan
  guidelines and the PTA rules. Without registration, messages may arrive from random
  numbers or be blocked.
- **Delivery rate and latency** vary by operator (Jazz, Zong, Telenor, Ufone); OTPs can be
  delayed or filtered as spam.
- **Delivery receipts** may be missing or inaccurate for some networks → our fallback
  timeout handles this.
- **Cost**: international A2P rates are usually much higher than local aggregators; Urdu
  doubles segment counts.
- **Mitigation**: WhatsApp fallback; keep the interface ready for a local SMS gateway
  (e.g. a PTA-registered local aggregator) as a drop-in provider; monitor delivery rate
  per operator in the message log report.

---

## 4. Email

- `EmailProvider.send({to, subject, text, html, locale})`: already rendered. `EMAIL_PROVIDER`
  picks `ses`, `smtp` or `mock`; SES uses `SES_REGION` and either keys or the server's IAM
  role. Attachments come with the first message that needs one.
- Options: **Amazon SES** (cheapest at volume, needs domain verification + production
  access request), **Resend** or **Postmark** (best developer experience/deliverability,
  higher price). Recommendation: **Amazon SES** if hosting on AWS, otherwise Postmark.
  **Decided: Amazon SES.**
- Dev: SMTP to Mailpit. SPF, DKIM, DMARC set up for the sending domain.
- Uses: email verification, password reset, order/return notifications, staff invites.
- Queue (5 tries) + logs like messaging (`message_logs.channel = EMAIL`). Customer emails use
  the editable plain-text templates, turned into HTML by us; staff emails have fixed texts
  (`apps/api/src/i18n/staff-emails.ts`). Both in en/ur;
  Urdu emails use `dir="rtl"` and a web-safe Urdu font stack.

---

## 5. Images

| Rendition | Max width | WebP quality | JPEG fallback quality | Use |
|---|---|---|---|---|
| thumb | 160 px | 70 | 72 | cart, order items, admin tables |
| small | 480 px | 75 | 78 | product cards, listings |
| medium | 960 px | 80 | 80 | product page |
| large | 1600 px | 82 | 82 | zoom / lightbox |
| blur | 20 px | 30 | — | base64 placeholder |

- Width-bound, aspect ratio kept, **never upscale** (if the original is 700 px wide,
  `medium` and `large` are not generated; the loader falls back to the largest available).
- Upload validation: JPEG/PNG/WebP by **magic bytes**, max 10 MB, max
  6000 × 6000 px, min 600 px on the long side for catalog images **[ASSUMPTION]**. Product
  photos (`CATALOG`) must also be at least 480 px wide: sizes are made by width, so a
  narrow portrait would look blurry on product cards.
- Processing job (sharp): `rotate()` (EXIF orientation) → strip metadata → resize →
  encode WebP + progressive JPEG (mozjpeg) → upload with
  `Cache-Control: public, max-age=31536000, immutable` and content-hashed keys
  (`img/{imageId}/{rendition}-{hash}.webp`). Record sizes in `images.renditions`.
- Delete: removes all renditions + original from storage (job), then the row.
- Frontend: `next/image` with a **custom loader** that maps the requested width to the
  nearest pre-generated rendition (no Next.js optimization), `sizes` per component (e.g.
  product card `(max-width: 768px) 50vw, 25vw`), `placeholder="blur"` with
  `blurDataURL`, lazy below the fold, `priority` for the main product image.
- CDN in front of the bucket (Cloudflare or CloudFront).
- **Built in Phase 6**: rules and sizes in `packages/shared/media`, rendering in
  `modules/media/services/image-file.ts`, `MediaImage` on the web. `thumb` is always
  generated, at the original's width when that is under 160 px (favicons). The 600 px
  minimum applies to `CATALOG`, `CATEGORY` and `BANNER`, not to logos. An `images` sweep
  every 30 minutes requeues lost jobs, fails uploads still unprocessed after 24 hours and
  deletes uploads that nothing used within 24 hours.
- Uploads pass through the web's `proxy.ts`. Next cuts request bodies off silently at
  `experimental.proxyClientMaxBodySize`; keep it above the 10 MB image limit.

---

## 6. Analytics (GA4 + Meta Pixel)

- IDs from store settings; scripts not loaded when empty; never loaded on `/admin`.
- Events: `page_view`, `view_item_list`, `view_item`, `search`, `add_to_cart`,
  `remove_from_cart`, `begin_checkout`, `add_payment_info`, `purchase`; Meta:
  `PageView`, `ViewContent`, `Search`, `AddToCart`, `InitiateCheckout`, `AddPaymentInfo`,
  `Purchase`.
- One `analytics` client module maps our events to both providers (items use SKU as
  `item_id`, price in major units, currency from settings).
- **Purchase once**: fired from the order page only when the API says
  `purchaseTrackable = true`, then acknowledged (`POST …/purchase-tracked`) which sets
  `purchase_event_sent_at`; `transaction_id`/`eventID` = order number so GA4/Meta also
  dedupe. For ONLINE it fires after payment success; for COD after order placement.
- **Server-side (recommendation: yes, phase 2 of analytics)**: Meta Conversions API +
  GA4 Measurement Protocol for `purchase` only, sent from the worker with the same event
  ID for deduplication. Worth it because ad blockers and iOS lose a large share of
  browser events, and COD purchases happen without a payment redirect. Requires capturing
  `_ga` client ID and `_fbp`/`_fbc` cookies at checkout (consent wording in Privacy page).
- Consent: no cookie banner legally mandated for Pakistan today, but keep a
  `analyticsConsent` switch in settings for markets that need it **[ASSUMPTION]**.

---

## 7. Sentry

- `@sentry/nestjs` (api + worker, BullMQ job failures captured with job name/id) and
  `@sentry/nextjs` (server + client).
- Release = git SHA; source maps uploaded in CI and deleted from the public build.
- `beforeSend`/`beforeBreadcrumb` scrub: request bodies on auth/checkout/payment routes,
  headers (`authorization`, `cookie`, `x-csrf-token`), query params (`token`, `otp`),
  fields matching the shared redaction list, phone/email patterns.
- `environment`: development / staging / production; sample rate for tracing 10 %
  **[ASSUMPTION]**.
- Built in Phase 1 (API and worker). Sentry 11's `dataCollection` is set to collect no
  user info, no cookies, no request/response bodies and only harmless request headers;
  `scrubEvent()` then also scrubs messages, exception values and stack-frame source
  lines, and drops frame variables. Disabled when `SENTRY_DSN` is empty.
- Alerts: new issue in production, failed jobs spike, payment amount mismatch, ledger
  mismatch, unmapped courier status.

---

## 8. Storage

- S3-compatible (`@aws-sdk/client-s3`), buckets: `public-media` (CDN, immutable images),
  `private` (originals, return photos, labels, PDFs, CSV imports/exports; signed URLs,
  10-minute expiry).
- The public bucket allows anonymous **reads** only (no listing). In development the
  one-shot `storage-init` Compose service sets that policy.
- Without `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and `S3_PUBLIC_BASE_URL` the API still
  boots; uploads answer `NOT_CONFIGURED`. `/health/ready` checks both buckets.
- Signed URLs are not built yet; they come with the first feature that shows a private
  file (labels in Phase 13, return photos in Phase 16).
- Lifecycle: CSV imports/exports deleted after 30 days.
