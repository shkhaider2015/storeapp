# 11 · Business workflows

Rules that sit on top of the state machines in [03](03-state-machines.md). Proposed
defaults are marked **[ASSUMPTION]** and repeated in [09](09-risks-and-decisions.md).

## 1. Checkout

1. Cart page → checkout page (SSR shell). Customer enters contact, address (city from our
   `cities` list), payment method, optional coupon.
2. `POST /store/checkout/quote` (no side effects) returns server-calculated lines,
   discount, shipping fee, COD fee, total, and problems (out of stock, coupon invalid,
   COD not allowed: over max value / phone blocked; later: no courier serves this city).
   Called on every relevant change; the UI only displays these numbers.
3. **Phone OTP for every order, ONLINE and COD** (decided): `POST /store/checkout/otp` →
   SMS (WhatsApp fallback) → customer enters code → `POST /store/checkout/otp/verify`
   returns a short-lived `phoneVerificationToken` bound to the phone. Skipped when the
   logged-in customer's verified phone equals the order phone. Placing an order without a
   valid token for the order phone is rejected by the API. A guest who proves the number of
   an existing account gets the order put into that account **[ASSUMPTION]**.
4. `POST /store/checkout/orders` with `Idempotency-Key`. In **one transaction** the server:
   recalculates everything (never trusts client prices/discounts; if the total is not the one
   the customer saw, 409 `TOTAL_CHANGED` and nothing is placed), validates coupon and COD rules, allocates the order number, inserts order + items
   (bilingual snapshots), decrements stock with conditional updates (`SALE` movements),
   records the coupon redemption, computes risk signals.
   The cart is emptied. After commit: Redis reservation key + delayed expiry job.
5. ONLINE → response contains the gateway redirect (hosted page). COD → order page. If the
   gateway gives no payment page, the order stands and its page offers a retry or COD.
6. Back from the gateway, `/checkout/return` asks our API to verify, every few seconds for half
   a minute, and then opens the order page whatever the result. The page never believes the
   address it was opened with.

The order page (`/order/<number>`) opens for the signed-in owner or the browser that placed the
order. The confirmation message links to the tracking page, which works anywhere but shows
masked data only.

Totals: `subtotal − discount + shipping_fee + cod_fee (+ tax_total, 0 now) = total`.
Rounding: percentage discounts round down to whole minor units; allocation across lines
uses largest-remainder so line discounts sum exactly to the order discount.

## 2. Stock reservation

| Topic | Design |
|---|---|
| When | At **place order** (step 4). Carts never reserve stock **[ASSUMPTION]** — reserving at cart level lets idle carts lock inventory. |
| Source of truth | PostgreSQL `product_variants.stock`, changed only via conditional update + movement. Overselling is impossible because the update fails when stock would go negative. |
| Redis | `resv:order:{orderId}` with TTL = payment window; holds `{variantId: qty}` and expiry. Informative only: the countdown and every decision use `reservation_expires_at`. |
| Expiry | BullMQ delayed job at `reservation_expires_at` + sweeper every 5 min over PG (`status = PENDING_PAYMENT AND reservation_expires_at < now()`) as a safety net (Redis key expiry events are not reliable). Before cancelling, the job calls the gateway verify API once, so a just-paid order is not cancelled. If the gateway doesn't answer, it waits up to 15 minutes more. |
| Release | Cancellation/expiry → `CANCELLATION_RELEASE` movements in the same transaction as the status change. |
| Proposed timers | **Online payment window: 30 min** from placing the order (gateway sessions are typically 15–30 min; leaves time for one retry or a switch to COD). **COD unconfirmed auto-cancel: 72 h** (ADMIN usually confirms within a working day; protects stock from orders nobody confirms). Both in settings. |
| Retry / switch | While `reservation_expires_at` is in the future the order page offers "Retry payment" (new attempt, previous PENDING attempt cancelled) and "Pay with COD instead" (no second OTP: the phone was verified at checkout; COD rules re-checked, COD fee added, total recalculated). A retry does **not** extend the window **[ASSUMPTION]**. |

## 3. COD fraud control

- OTP required for all orders (see checkout step 3). OTP: 6 digits, 5 min TTL, max 5 verify attempts,
  stored hashed in Redis. Request limits: 1 per 60 s, 5 per hour per phone, 20 per hour
  per IP (shared constants).
- `phone_risk_profiles` updated from order events (placed and cancelled since Phase 11;
  delivered, refused and RTO with shipments).
- ADMIN can set a phone to **BLOCKED** (COD hidden at checkout; ONLINE still allowed) or
  **FLAGGED** (order placed with `requires_manual_review = true`).
  The page `/admin/phone-risk` finds a number, shows its history and sets the status with a
  reason. Checkout tells a customer about a block only after the number was proved.
- **Risk signals** (each adds its weight to `risk_score`; a COD order from score 50 on needs a
  manual review, never an automatic refusal). Weights and limits are in
  `packages/shared/src/risk/risk.ts`:
  - Phone flagged or blocked by staff (100).
  - Refusal/RTO ratio for the phone ≥ 30 % with ≥ 2 finished COD orders (50).
  - First order from a new phone **and** total above the setting `cod_review_order_value` (30).
  - ≥ 3 orders within 24 h from the same phone (40) or IP (20: mobile networks share them).
  - ≥ 3 different names or addresses used with one phone in 30 days (25).
  - Very short address or one without any number (20).
  - Ship city where ≥ 30 % of at least 20 finished COD orders in 90 days were refused (20).
  - Disposable email domain (20).
  - Phone OTP verified, but the customer could not be reached on the confirmation call (30;
    ADMIN logs the call as "no answer"; counted in the profile's `unreachable`). Built in
    Phase 12.
  - Later: device fingerprint, courier-shared blacklist if a courier offers one.

## 4. Order confirmation (ADMIN)

Confirm screen shows: items, totals, risk signals and phone history, and **per-courier
serviceability for the ship city** (served / blocked by override / not served / COD not
available). Blocked or non-serving couriers are disabled; the API rejects them too.
Confirming creates the PICK task.

**Built in Phase 12** (`AdminOrderActionsService`, `/admin/orders/:id`). Confirming checks the
version, the courier (`serviceability()`: an `ALLOW` override includes cash on delivery; a city
never synced is not served), a blocked phone for COD, and for an order that needs a review
`orders.confirm_flagged` plus a note. It publishes `order.confirmed`, where Phase 13 starts the
PICK task. ADMIN logs confirmation calls on the order: "no answer" adds the `UNREACHABLE` risk
signal (30) to the order, counts for the phone, and can tip a COD order into a review.

### Booking at confirmation vs. at packing (you asked for the trade-offs)

| | Book at **packing** (current default) | Book at **confirmation** |
|---|---|---|
| Weight/dimensions | Actual, measured | Estimated from variant weights; courier may re-weigh and charge differences |
| Edits after confirmation | Free until packing | Every address/item/COD-amount edit needs a courier update or cancel + rebook |
| Cancellations before packing | Nothing to cancel at courier | Must cancel booking; some couriers charge or make it manual |
| Label printing | At pack bench, right when needed | Can be pre-printed in batches (faster picking/packing) |
| Courier pickup scheduling | Booked during the day as parcels finish | Courier knows the day's volume earlier |
| Failure visibility | Booking failures surface at the pack bench (order waits in PACKING) | Surface earlier, before any physical work |

Recommendation: keep **booking at packing** for accuracy and fewer cancellations, with an
option to switch per deployment if a courier needs earlier notice.

## 5. Fulfillment

- **Picking**: per-item checklist with image, SKU, variant attributes, qty. Picker ticks
  each line (quantity stepper for qty > 1). All ticked → PICKED.
- **Verification**: different staff member; per-item check (`quantity_checked`, future
  `scanned_value`). Mismatch → reason required (`WRONG_ITEM`, `QTY`, `MISSING`, `DAMAGED`)
  → VERIFY task REJECTED → order to PICKING with a round-2 pick task (original picker).
- **Packing**: package count, weight, dimensions per package (limits from shared constants)
  → booking job → label + invoice + packing slip PDFs → "Mark ready".
  Booking failure → shipment `BOOKING_FAILED`, order stays PACKING, appears in ADMIN's
  "Failed bookings" with the courier error; ADMIN retries, edits, or changes courier.

**Built in Phase 13** (`modules/fulfillment`, `modules/shipments`, `modules/documents`; the rules
per stage are `STAGE_RULES` in `packages/shared/fulfillment`). Decisions made while building it:
- Separation of duties counts in both directions and over all rounds: whoever picked an order
  never verifies it, and whoever verified it never picks it again.
- After a mismatch the right lines keep their ticks for the original picker. If that person may
  no longer pick, the task waits in the queue, unticked.
- Scanning is typing: a barcode or SKU and Enter ticks one unit. A code that is not in the order
  is refused.
- Booking runs in the worker. A refusal by the courier fails at once; an unreachable courier is
  tried again first. The packer may correct the parcels and book again, or ADMIN does it from
  **Shipments**, also with another courier. "Mark ready" needs the booking **and** its label.
- Holding an order keeps its booking. A hold that ends gives the work back to the same person at
  the same stage. Taking a PACK task back also keeps the booking.
- Cancelling a booking (not the order) sends the order back to its packer.
- Invoice and packing slip are printed in the customer's language unless staff choose the other.
  The packing slip has no prices. A customer's own invoice download is still to come.

### Item out of stock or damaged at picking

Picker reports the issue on the line (type, quantity, note) → task BLOCKED → order ON_HOLD
→ ADMIN gets it in "On hold". ADMIN chooses:

| Resolution | Effect |
|---|---|
| **Found** (miscount) | Task resumes with the same picker |
| **Substitute** with another variant (customer agreed by phone) | Order edit: line swapped, `ORDER_EDIT` movements; price difference handled like any edit (§6) |
| **Cancel the line(s)** | Partial cancel: `CANCELLATION_RELEASE` is **not** posted for missing stock; instead a `MANUAL_ADJUSTMENT` (reason "count discrepancy") fixes the system stock; totals recalculated; ONLINE paid → partial refund; COD → courier amount reduced; customer notified |
| **Wait for restock** | Stays ON_HOLD with a note/ETA; appears in SLA alerts |
| **Cancel the order** | Normal cancellation flow |

Damaged unit: `DAMAGED_WRITE_OFF` movement for the damaged unit. If another sellable unit
exists the picker continues (the write-off consumed stock that was free); else as above.
**Built in Phase 13**: `IssueResolutionService`. While an issue is open the order can only leave
the hold through a decision (or by being cancelled). Substituting and cancelling lines are
order edits and may ask for the coupon and balance decisions of §6. The corrections above are
posted together with the decision, so nobody has to remember them.

Whenever a physical count disagrees with the system, ADMIN is prompted to post an
inventory adjustment so the ledger stays true.

## 6. Order editing rules (ADMIN)

Every edit goes through `OrderEditService`: recalculates on the server, posts
`ORDER_EDIT` movements for quantity deltas (fails if stock insufficient), writes
`order_edits`, `status_history` (if status changes) and audit log, and re-sends the
tracking link if the contact phone changed.

| Stage | Contact/name/phone | Address / city | Items / quantities | Shipping fee / discount |
|---|---|---|---|---|
| PENDING_PAYMENT | ✗ (customer may cancel; ADMIN may cancel) | ✗ | ✗ | ✗ |
| PENDING_CONFIRMATION, CONFIRMED, ON_HOLD | ✓ | ✓ (re-check courier serviceability; may require re-selecting courier) | ✓ | ✓ |
| PICKING → VERIFIED | ✓ | ✓ | ✓ but order returns to **CONFIRMED** (open tasks cancelled, re-pick) | ✓ |
| PACKING (booked), READY_FOR_COURIER | ✓ if courier supports update, else **cancel + rebook** | **Cancel + rebook** | Cancel booking → back to CONFIRMED | Changes COD amount → courier update or cancel + rebook |
| HANDED_TO_COURIER and later | Only through re-attempt (address/phone correction sent to courier) | Same | ✗ | ✗ |

Coupon on edit: the original coupon is kept and recalculated on the new lines (its expiry
is not re-checked). If the new subtotal falls below the coupon minimum, ADMIN must
choose "keep discount" (requires note) or "remove". Manual discounts need
`orders.edit_discount`.

**Built in Phase 12**: the table is `ORDER_EDIT_RULES` in `packages/shared/orders/order-admin.ts`;
each cell says whether the part may change, whether the order goes back to CONFIRMED
(`EDIT_RESTART`), and what the courier booking needs (`UPDATE`, `REBOOK`, `CANCEL`). Decisions
made while building it:
- Pricing: lines keep the price they were sold at; new lines take today's price. The coupon is
  recalculated with its dates, limits and being switched off not checked again. The COD fee stays
  as charged. The delivery fee is the city's current rate unless staff set one
  (`shipping_fee_override`, before a free-shipping coupon). A contact-only edit prices nothing.
- The staff discount comes after the coupon and is spread over every line. Removing a coupon
  needs `orders.edit_discount` unless the new lines left its minimum behind; the coupon's use is
  then given back. The reason every edit needs is the note "keep discount" asks for.
- A removed line keeps its row with quantity 0. An order keeps at least one item; to drop all,
  cancel it.
- The courier column is recorded on the edit (`courier_action`) and published (`order.edited`).
  Since Phase 13 (`BookingChangesService`) the courier is asked first, outside the transaction,
  and the edit is saved only when it agreed; otherwise 409 `COURIER_REQUEST_FAILED` and nothing
  changes. `UPDATE` becomes `REBOOK` for a courier that cannot change bookings. Either way there
  is a new label, so an order that was ready goes back to its packer. While a booking is being
  made, edits answer 409 `BOOKING_IN_PROGRESS`. Only the recipient's name and phone are the
  courier's business; a change of the contact alone leaves the booking as it is. For charges, the courier is involved only when the amount
  to collect changes.
- A new city re-checks the courier chosen at confirmation; when it does not serve the city, the
  edit needs `courierId` of one that does. Before confirmation nothing is checked: confirming does.
- Messages: a new total sends `ORDER_UPDATED` (SMS, and email when there is one); a new contact
  phone without a new total sends `ORDER_TRACKING_LINK` to it.
- Personal data in `order_edits.changes` is masked, because the row can never be erased.

### Paid ONLINE order total changes

| Change | Handling |
|---|---|
| Total goes **down** | Refund the difference: gateway partial refund if supported, else a manual refund record (bank/wallet). Booking can proceed immediately. |
| Total goes **up** | ADMIN chooses: **(a) collect difference on delivery** (shipment `cod_amount = balance`, order gets a mixed payment, customer informed by SMS) — default **[ASSUMPTION]**; or **(b) send a payment link** for the balance, if the gateway supports it (new payment attempt for the balance). The order cannot be booked until a choice is made. |
| COD order | Courier COD amount = new total (before booking); after booking requires courier update/rebook. |

**Built in Phase 12**: `editBalance()` and `amountToCollect()`/`refundDue()` in
`packages/shared/orders/order-admin.ts`. A total that goes up answers 409
`BALANCE_DECISION_REQUIRED` until the edit says `balanceChoice: COLLECT_DIFFERENCE`; the payment
link (b) needs a gateway that has them (L1). The tracking page shows the amount to have ready
for the courier. A refund due stays on the order until Phase 16 pays it out.

## 7. Delivery failure and re-delivery

1. Courier status maps to DELIVERY_FAILED → `delivery_attempts` row with mapped reason →
   order DELIVERY_FAILED → customer message → ADMIN "Failed deliveries" list (with attempt
   count, reason, customer contact, call-log notes).
2. ADMIN decides (call the customer first):
   - **Re-attempt**: same booking via courier re-attempt API where supported (optionally
     with corrected address/phone); shipment REATTEMPT_REQUESTED, order IN_TRANSIT.
     If the courier cannot re-attempt via API: ADMIN records that it was requested on the
     courier portal (manual action, still logged).
   - **Return to origin**: courier RTO request; order RETURNING; RTO return auto-created.
   - **After RETURNED**, ADMIN may **re-dispatch** (new booking from PACKING, new tracking
     number, attempt counter continues) or close it (ONLINE refund per policy; COD voided).
3. **Max attempts: 3** (configurable). When reached, only RTO is offered. Many couriers
   auto-RTO after their own limit — we follow the courier's status if it arrives first.

## 8. Returns

### Types

| Type | Trigger | Physical return | Typical resolution |
|---|---|---|---|
| CUSTOMER_RETURN (change of mind, size) | Customer, within return window after DELIVERED | Reverse pickup or drop-off | Refund or exchange |
| DAMAGED_ITEM | Customer, within window; photos required | Usually yes; ADMIN may waive ("keep item") for low value | Refund or replacement, shipping refunded |
| WRONG_ITEM | Customer; photos required | Yes | Replacement (or refund), shipping refunded |
| RTO | System, when courier starts RTO | Courier returns parcel | Inspection → restock; ONLINE refund per policy; COD void |
| LOST_IN_TRANSIT | System (courier says lost) or ADMIN | None | Reship (replacement order) or refund; courier claim tracked in note |

### Eligibility (decided)
- Return window from settings (default **7 days** after `delivered_at`), editable by ADMIN.
- **ADMIN decides which categories cannot be returned**: a "Returnable" switch on each
  category in the admin category form (inherited by subcategories unless they set their
  own), with an optional per-product override. A "Non-returnable categories" list is
  generated automatically on the Return policy page and a "Final sale – not returnable"
  note is shown on those product pages and in the cart. Non-returnable items can still be
  reported as DAMAGED_ITEM (arrived damaged) or WRONG_ITEM.
- **Items broken or damaged by the customer cannot be returned.** The request form asks
  the customer to confirm the item is unused, undamaged and in original packaging; at
  inspection, items found broken/used are **rejected** (no refund, no restock), the
  customer is notified with the inspection photos, and the item is sent back or held for
  collection per the return policy.
- Per item and per quantity; one item can be in only one open return at a time;
  returned quantity ≤ delivered − already returned.
- Guests can start a return from the order page using order number + phone OTP.

### Flow
1. **Request**: items, quantities, reason, photos (up to 5, private bucket),
   desired resolution (refund / exchange with chosen variant), method (pickup / drop-off).
2. **ADMIN review**: approve (optionally change method or resolution) or reject with a
   reason (customer notified). Exchange approval **reserves** the replacement variant
   right away (replacement order created in `PENDING_CONFIRMATION`-like hold, `SALE`
   movement) so it does not sell out.
3. **Pickup**: reverse pickup booking via courier where supported (`shipments`,
   direction REVERSE), or drop-off instructions.
4. **Receive & inspect** (warehouse screen): per item — quantity received, restock
   (→ `RETURN_RESTOCK`), write off (→ `DAMAGED_WRITE_OFF`, for items that arrived damaged
   from our side or were damaged by the courier), or **reject** (broken/used by the
   customer, or not as described: no refund, photos required, customer notified).
5. **Resolve**:
   - Refund → `refunds` row(s). ONLINE: gateway refund where supported, else manual.
     COD: manual (bank transfer / JazzCash / Easypaisa), payee details collected from the
     customer (encrypted), ADMIN completes with the transaction reference.
   - Exchange → replacement order released to fulfillment (CONFIRMED). Price difference:
     higher → collect on delivery or payment link; lower → refund the difference.
     For DAMAGED/WRONG the replacement may ship **before** the original is received
     (ADMIN choice).
6. **Complete** when all refunds are completed and any replacement order exists.

### Refund amounts (proposal, configurable later)
- Item refund = `(unit_price × qty) − allocated discount share` (so a returned item
  never refunds the discount it did not "pay").
- **Shipping fee**: refunded for our-fault cases (DAMAGED, WRONG, LOST) and full
  cancellations before dispatch; **not** refunded for change-of-mind returns or RTO
  caused by the customer (refused/unavailable). **[ASSUMPTION]**
- **COD fee**: never refunded once delivered, except our-fault cases. **[ASSUMPTION]**
- Free-shipping threshold: a partial return that drops the order below the threshold
  does **not** claw back shipping **[ASSUMPTION]** (simpler, customer-friendly).
- **Courier costs for reverse pickups and RTO (refused/undeliverable parcels) are paid by
  the store** (decided). They are never deducted from a customer's refund; they are
  recorded on the shipment (`courier_charges`) for reporting.
- Store credit: not built. `refunds.method` reserves `STORE_CREDIT` so a wallet can be
  added later without changing refunds.

### Effects on coupons
- Order cancelled or RTO **before delivery** → redemption `REVERSED`, usage count restored.
- Returns after delivery → usage **not** restored **[ASSUMPTION]**; the discount share is
  excluded from the refund instead.

### Effects on COD reconciliation
- RTO and cancelled COD orders → payment `VOIDED`, excluded from "expected collections".
- Return after delivery → the COD amount was collected and will be settled normally;
  the refund is a separate outgoing manual refund. The reconciliation report shows
  collected, settled, refunded and net per period.

### Screens
- Customer: "Return items" on a delivered order; return status page with timeline;
  upload photos; payee details form for COD refunds.
- ADMIN: returns list (filters: type, status, age), return detail (approve/reject,
  book pickup, timeline, photos), receive & inspect screen (usable on a tablet),
  refunds queue (pending manual refunds to pay), exchanges.

## 9. COD reconciliation

- **Expected**: COD orders DELIVERED in a period with `cod_amount`.
- **Collected**: payment `COLLECTED_BY_COURIER` (from tracking, courier payment-status API
  where available, or ADMIN override).
- **Settled**: linked to a `courier_settlements` row (from courier settlement API, or
  entered/uploaded by ADMIN from the courier's statement CSV), with courier charges.
- Report: per courier and date range — delivered vs collected vs settled, outstanding
  ageing (0–7, 8–14, 15+ days), mismatches (settled amount ≠ COD amount), voided.

## 10. Customer accounts, linking and privacy

- A customer can sign up with email+password, phone+OTP, or both; each identifier is
  verified independently. Login works with either.
- **Adding an identifier**: verifying an email/phone that already belongs to **another**
  account is refused ("already in use"); merging accounts is a support action for a later
  phase **[ASSUMPTION]**.
- **Guest orders**: when a customer verifies a phone (or email), guest orders with the same
  `contact_phone_e164` (or `contact_email`) and `customer_id IS NULL` are attached
  automatically and shown in their history (ownership is proven by verification), when
  `CustomerIdentifierVerifiedEvent` is published.
- **Account deletion**: refused while orders are active or returns/refunds open.
  Otherwise: customer row anonymized (name → "Deleted customer", email/phone/password
  cleared, addresses deleted), orders keep financial data but contact/shipping fields are
  replaced with anonymized values except city, carts and sessions deleted. Phone risk
  profile is re-keyed to a salted hash so fraud protection still works without storing
  the number. Audit logs never store raw customer PII in diffs (masked at write time),
  so append-only logs do not need to be changed.

## 11. Cart and totals

### Cart
- A guest's cart belongs to the browser (cookie `sa_cart`), a customer's to the account.
  Limits (`CartLimits`): 10 units of one variant, 50 different variants, 30 days after the
  last use for a guest.
- Prices, stock and availability are read live on every request. A cart never reserves stock
  and never says how much is left.
- An item that is no longer sold, is sold out, or has less stock than the quantity stays in
  the cart with its `problem`. The first two cost nothing. All of them block checkout.
  Lowering a quantity always works.
- **Merge on sign-in**: the first cart request after signing in, however the customer signed
  in, adds the guest cart to the account's and empties the guest's. Quantities add up to the
  limit and the stock. The account's own quantities are never lowered. Items that did not fit
  are reported once (`REMOVED`, `REDUCED`), and the page keeps the message until it is read.
  The account's coupon wins; without one, the guest's moves over.
- A customer whose access token has expired gets 401 from the cart, not an empty guest cart.
  The web app refreshes the session and retries; once the session is over, as a guest.

### Totals
`PricingService.quote()` is the only place that works out totals: for the cart, the checkout
quote, order placement and the switch to COD; for order edits later. In this order:

1. Items: unit price × quantity.
2. Discount of the coupon (§12), shared out over the covered lines in proportion to their
   prices by largest remainder. The shares are whole paisa and add up exactly.
3. Delivery: the fee of the city's active zone, otherwise the store's default fee. Free from
   the zone's threshold, or the store's when the zone has none. The threshold is compared
   with the items **after** the discount **[ASSUMPTION]**.
4. COD fee, only when the payment method is COD.
5. Tax: 0 (prices are final).

Before the city is known the total is without delivery. The cart shows how much is missing for
free delivery only when the answer is the same in every city.

## 12. Coupon rules

An order takes one coupon. Codes are stored in upper case and read in any case.

- `PERCENTAGE`: of the covered items, rounded down to whole paisa once per order, up to
  `max_discount`. `FIXED`: at most the price of the covered items. `FREE_SHIPPING`: the
  delivery fee becomes 0.
- **Covered items**: everything, products listed in the chosen categories or below them (as
  primary or extra category), or the chosen products. `exclude_sale_items` leaves out variants
  with a compare-at price.
- `min_order_value` is compared with the **whole** cart before the discount
  **[ASSUMPTION]**.
- `starts_at` is the first moment it works, `ends_at` the first moment it no longer does.
- Uses per customer count `ACTIVE` redemptions by account or by phone: the order's, or the
  account's verified one.
- A coupon for one payment method still applies while no method is chosen.
- The reason given is the first of: not found or switched off, expired, used up, already
  used, not started, covers nothing, below the minimum, wrong payment method.
- A coupon that stops fitting stays in the cart with the reason and takes nothing off. It
  works again once the reason is gone.
- Codes can be guessed, so applying one has the stricter rate limit of sign-in.
- The code and type cannot change after creation. Deleting is soft and frees the code.
- Applying a coupon to a cart reserves nothing. It is redeemed with the order (a conditional
  update of `times_used` and a `coupon_redemptions` row, in the order's transaction) and given
  back when the order is cancelled (§8).
