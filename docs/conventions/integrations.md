# Integrations conventions

Design background: [07-integrations.md](../07-integrations.md),
[11-workflows.md](../11-workflows.md).

## Provider pattern

| Integration | Interface | Implementations |
|---|---|---|
| Online payment | `PaymentProvider` | `MockPaymentProvider`, `RapidPaymentProvider` (stub until docs arrive) |
| Couriers | `CourierProvider` | `MockCourierProvider`, `PostExProvider` stub, `TcsProvider` stub |
| SMS / WhatsApp | `MessagingProvider` | Mock, Twilio SMS (primary), Twilio WhatsApp (fallback) |
| Email | `EmailProvider` | Mock, SMTP (Mailpit in dev), Amazon SES (production) |
| Storage | `StorageService` | S3-compatible (SeaweedFS in dev) |

- Business code depends on the interface only; the concrete provider is chosen by env var
  in the module factory.
- Each provider declares `capabilities` (e.g. webhooks, partial refunds, re-attempt,
  reverse pickup, COD settlement). UI and services branch on capabilities, never on
  provider names.
- A provider missing its credentials is reported as "not configured" and its features are
  disabled; the app still boots.
- **Do not invent endpoints, field names or status codes** for Rapid Gateway, PostEx or
  TCS. Their real implementations are phases L1–L3 and wait for vendor docs.

## Mocks

- Every interface has a mock used in development, unit tests, API e2e and Playwright.
- Test-only endpoints (read the last message, run the bookings, push courier event) exist
  only when `NODE_ENV=test` and are never registered otherwise.

## Payments

- Card data never touches our servers: hosted page or gateway-hosted fields only.
- Every gateway request/response is logged in `payment_transactions` with sensitive
  fields redacted.
- The authoritative result comes from a verified webhook or the verify API, never from the
  browser redirect alone.
- Webhooks verify the signature over the **raw** body (`req.rawBody`), then dedupe by provider
  event ID before doing anything. The job then calls `verifyPayment()`; the event's own status
  is never applied.
- A scheduled job re-checks orders stuck in `PENDING_PAYMENT`; the expiry job calls verify
  once before cancelling.
- Every result goes through `OrderPaymentsService`, whoever brought it (webhook, job, the
  customer's page), so late and double payments are handled in one place
  ([docs/03](../03-state-machines.md#late-payments)).
- `MockPaymentProvider.unreachable = true` lets a test see what happens while the gateway is
  down.
- Refunds through the gateway where supported; otherwise manual refunds recorded by ADMIN
  with method, reference and actor.

## Couriers

- Courier status codes map to our shipment statuses through the mapping table. Unknown
  codes are logged to the unmapped-status table and alerted, never thrown.
- No webhook → BullMQ polling every 30 min with back-off, using bulk tracking where
  available and respecting rate limits.
- Booking happens when the packer submits package details. Store tracking number, booking
  request/response (redacted) and label on the shipment.
- Throw `CourierRejectedError` only when the courier understood and refused: it is not retried
  and staff read its message. Send our shipment id as the booking's reference on every try.
- A booking failure leaves the order in PACKING and puts it on ADMIN's failed bookings
  list.
- City serviceability comes from the coverage table (synced + ADMIN overrides); blocked
  couriers are rejected by the API, not just disabled in the UI.

## Messaging and email

- Send only through BullMQ queues with retries; never from the request path.
- Log every message in `message_logs` (recipient, channel, template, status, provider ID,
  error, fallback used). OTP bodies are stored redacted.
- Send customer messages with `MessagingService.send()`. A new message needs its event in
  `MESSAGE_EVENTS` (`packages/shared`), a migration for the two CHECK constraints, and seeded
  templates in both languages. Pass codes and links as values, never in a text of your own:
  that is how they stay out of the logs.
- Phone numbers are normalized to E.164 (`+92…`) with `toPkMobile()` (`@storeapp/shared/phone`)
  or the `PkMobileField` DTO decorator.
- In development, texts and WhatsApp messages appear in Mailpit (`MESSAGING_PROVIDER=mailbox`).
- A delivery-report webhook verifies the signature and records the event with
  `WebhookEventsService.record()` in the transaction of its change.
- SMS failure falls back to WhatsApp. Messages are one-way and transactional; never build
  features that need a customer reply.
- Templates are bilingual and selected by the customer's language.

## Storage and images

- Accept only JPEG, PNG and WebP, checked by magic bytes. Limits: 10 MB, max 6000 px,
  min 600 px long side.
- Processing happens in the worker with sharp: auto-rotate, strip metadata, never
  upscale, WebP renditions 160/480/960/1600 (+ JPEG fallback) and a blur placeholder.
- Public renditions use long-lived immutable cache headers. Return photos and labels go
  in a private bucket, served through signed URLs.
- Deleting an image deletes all its renditions (queued job).
- A record that shows an image stores its id through `ImagesService.attach()` and drops it
  through `ImagesService.release()`, in its own transaction. Add every new foreign key to
  `images` to `IMAGE_REFERENCES`: an image nothing references is deleted after 24 hours.

## Analytics

- GA4 and Meta Pixel load only when their IDs are set in settings, never on admin pages.
- `purchase` fires once per order (deduplicated), with the server-side Conversions API /
  Measurement Protocol event sharing the same event ID.

## Sentry

- `beforeSend` scrubs PII and secrets. Release = git SHA; source maps uploaded in CI.
  Trace sampling 10 %.

## Secrets

- All credentials in env vars with separate sandbox/UAT and production values; each new
  one is added to `.env.example`. Never log or return them.
