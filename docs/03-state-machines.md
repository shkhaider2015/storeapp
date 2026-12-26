# 03 · State machines

Separate machines, each with its own status column and transitions recorded in
`status_history` (from, to, actor, reason, timestamp):

| Machine | Column | Lives on |
|---|---|---|
| Order | `orders.status` | order |
| Payment (order-level) | `orders.payment_status` | order, derived from `payments` + refunds |
| Payment attempt | `payments.status` | payment |
| Fulfillment task | `fulfillment_tasks.status` | task |
| Shipment | `shipments.status` | shipment (forward and reverse) |
| Return | `return_requests.status` | return request |
| Staff user | `staff_users.status` | staff account ([§7](#7-staff-users)) |

**Implementation rule**: every machine is a transition table in `packages/shared`
(`{ from, to, event, allowedActors, guard }`). A single `StateMachineService.transition()`
validates the transition, runs guards, updates the row with an optimistic `version` check,
writes `status_history` and emits a domain event — in one transaction. No code sets a
status column directly. The admin UI reads the same table to decide which buttons to show.

**Built in Phase 1** (`packages/shared/src/state-machines`). The tables are the source of
truth; where they refine the diagrams below:
- ADMIN can cancel from every status before `HANDED_TO_COURIER`, including the claimed
  `PICKING`/`VERIFYING`/`PACKING` (open tasks are cancelled), as the brief requires.
- `DELIVERY_FAILED → RETURNING` can also come from the courier (auto-RTO), matching the
  shipment machine.
- Forward and reverse shipments are two machines (`shipment`, `reverse-shipment`) over
  the same `ShipmentStatus` values.
- Payment attempts: `CREATED → FAILED` when the gateway session can't be created.
- Each transition lists the actor types allowed (`STAFF`, `CUSTOMER`, `SYSTEM`,
  `WEBHOOK`, `JOB`); courier-driven transitions also allow `STAFF` for ADMIN's manual
  override.
- **Phase 12**: `EDIT_RESTART` (STAFF) takes an order from `PICKING` … `READY_FOR_COURIER`
  back to `CONFIRMED` when an edit changes its items (docs/11-workflows.md §6). `HOLD` stores
  the status it came from in `held_from_status`; `RESUME` always goes back to `CONFIRMED`,
  waiting for a picker (Phase 13 decides what a resumed task does with the field).

---

## 1. Order status

```mermaid
stateDiagram-v2
  [*] --> PENDING_PAYMENT: place order (ONLINE, OTP ok)
  [*] --> PENDING_CONFIRMATION: place order (COD, OTP ok)
  PENDING_PAYMENT --> PENDING_CONFIRMATION: payment succeeded
  PENDING_PAYMENT --> PENDING_CONFIRMATION: customer switches to COD
  PENDING_PAYMENT --> CANCELLED: payment window expired / customer cancels
  PENDING_CONFIRMATION --> CONFIRMED: ADMIN confirms + selects courier
  PENDING_CONFIRMATION --> CANCELLED: ADMIN/customer cancels, COD auto-cancel timeout
  CANCELLED --> PENDING_CONFIRMATION: late payment, stock still there

  CONFIRMED --> PICKING: picker claims (or ADMIN assigns)
  PICKING --> CONFIRMED: claim released
  PICKING --> PICKED: all items picked
  PICKED --> VERIFYING: verifier claims (≠ picker)
  VERIFYING --> PICKED: claim released
  VERIFYING --> PICKING: mismatch (re-pick task)
  VERIFYING --> VERIFIED: all items verified
  VERIFIED --> PACKING: packer claims
  PACKING --> VERIFIED: claim released (before booking)
  PACKING --> READY_FOR_COURIER: booked + label printed
  READY_FOR_COURIER --> HANDED_TO_COURIER: manifest handover / first courier scan

  CONFIRMED --> ON_HOLD
  PICKING --> ON_HOLD: item out of stock / damaged
  VERIFYING --> ON_HOLD
  PACKING --> ON_HOLD
  ON_HOLD --> PICKING: released, the same picker goes on
  ON_HOLD --> VERIFYING: released, the same verifier goes on
  ON_HOLD --> PACKING: released, the same packer goes on
  ON_HOLD --> CONFIRMED: released, nobody had it or the items changed
  READY_FOR_COURIER --> PACKING: booking changed or cancelled (new label)

  HANDED_TO_COURIER --> IN_TRANSIT
  IN_TRANSIT --> OUT_FOR_DELIVERY
  OUT_FOR_DELIVERY --> DELIVERED
  OUT_FOR_DELIVERY --> DELIVERY_FAILED
  DELIVERY_FAILED --> IN_TRANSIT: ADMIN: re-attempt
  DELIVERY_FAILED --> RETURNING: ADMIN: return to origin
  IN_TRANSIT --> RETURNING: courier starts RTO
  RETURNING --> RETURNED: parcel received at warehouse
  RETURNED --> PACKING: ADMIN re-dispatches (new booking)
  IN_TRANSIT --> LOST: courier declares lost

  CONFIRMED --> CANCELLED
  PICKED --> CANCELLED
  VERIFIED --> CANCELLED
  READY_FOR_COURIER --> CANCELLED: cancels courier booking first
  ON_HOLD --> CANCELLED
  DELIVERED --> [*]
  RETURNED --> [*]: closed (refund for ONLINE via RTO return)
  CANCELLED --> [*]
```

### Status meanings and the queue convention

| Status | Meaning | Shown in queue |
|---|---|---|
| PENDING_PAYMENT | ONLINE order placed, stock reserved, waiting for gateway confirmation | — |
| PENDING_CONFIRMATION | Paid ONLINE or verified COD; waiting for ADMIN to confirm and choose courier | ADMIN "To confirm" |
| CONFIRMED | Confirmed, courier selected; **waiting for a picker** | Picking queue |
| PICKING | Claimed by / assigned to a picker | Picker's "My tasks" |
| PICKED | Picked; **waiting for a verifier** | Verification queue |
| VERIFYING | Claimed by a verifier | Verifier's "My tasks" |
| VERIFIED | Verified; **waiting for a packer** | Packing queue |
| PACKING | Claimed by a packer; package details → booking → label | Packer's "My tasks"; failed bookings list if booking failed |
| READY_FOR_COURIER | Booked, labelled, boxed, waiting for rider | Handover screen |
| HANDED_TO_COURIER | On a handed-over manifest, or courier's first scan received | — |
| IN_TRANSIT / OUT_FOR_DELIVERY | From courier tracking | — |
| DELIVERED | Terminal for fulfillment; return window starts | — |
| DELIVERY_FAILED | Courier reported a failed attempt; **ADMIN decision required** | ADMIN "Failed deliveries" |
| RETURNING | Return to origin (RTO) in progress | ADMIN RTO list |
| RETURNED | RTO parcel received back; inspection happens via the auto-created RTO return | ADMIN |
| ON_HOLD | Blocked by a fulfillment issue or manual hold; `held_from_status` stores where to resume | ADMIN "On hold" |
| CANCELLED | Final, except for a [late payment](#late-payments) | — |
| LOST | Terminal; triggers a LOST_IN_TRANSIT return/claim | ADMIN |

Convention: **`-ED` = waiting for the next stage, `-ING` = someone is working on it.**
The queue is "orders in the `-ED` status for the previous stage"; the task row tracks who
claimed it. This is a small refinement of your lifecycle (CONFIRMED doubles as "waiting
for picking") — flagged in [09](09-risks-and-decisions.md).

### Guards (selection)

- `→ CONFIRMED`: courier selected and **effective-serviceable** for the ship city; if COD,
  phone not BLOCKED; if `requires_manual_review`, confirming requires the
  `orders.confirm_flagged` permission and a note.
- `→ VERIFYING`: claimer did not complete any PICK task for this order (separation of
  duties). Enforced in the service, not just hidden in UI.
- `→ READY_FOR_COURIER`: forward shipment `BOOKED` and label generated.
- Leaving `ON_HOLD`: no fulfillment issue may be open (409 `FULFILLMENT_ISSUE_OPEN`).
- `→ CANCELLED`: only before `HANDED_TO_COURIER`. From
  `PACKING`/`READY_FOR_COURIER` the courier booking must be cancelled successfully first
  (if the courier API fails, the cancel is blocked with an error and an alert; ADMIN can
  force-cancel with a note after cancelling manually on the courier portal).
- Customer self-cancel: allowed only in `PENDING_PAYMENT` and `PENDING_CONFIRMATION`
  **[ASSUMPTION]**.
- `DELIVERY_FAILED → IN_TRANSIT (re-attempt)`: only if `delivery_attempt_count <
  max_delivery_attempts` and the courier supports re-attempt; otherwise only RTO.

### Side effects (on entering a status)

| Status | Effects |
|---|---|
| PENDING_PAYMENT | `SALE` movements, reservation key in Redis, delayed expiry job, payment attempt created |
| PENDING_CONFIRMATION | Order-confirmation message (with tracking link) — sent once, at the first entry; GA/Meta purchase event (once) |
| CONFIRMED | PICK task created (WAITING) |
| PICKED | VERIFY task created |
| VERIFIED | PACK task created |
| HANDED_TO_COURIER | "Handed to courier" message (courier name + tracking no.) |
| OUT_FOR_DELIVERY / DELIVERED / DELIVERY_FAILED | Messages; risk profile counters; COD payment → COLLECTED_BY_COURIER on DELIVERED |
| CANCELLED | `CANCELLATION_RELEASE` movements for un-shipped quantities, coupon redemption reversed, open payment attempts closed, cancellation message; later: refund created for paid ONLINE (until then the order stays `PAID`), open tasks cancelled |
| RETURNING | RTO return request auto-created (type RTO) |
| LOST | LOST_IN_TRANSIT return/claim auto-created |

---

## 2. Order payment status (`orders.payment_status`)

```mermaid
stateDiagram-v2
  state ONLINE {
    [*] --> UNPAID
    UNPAID --> PAID: attempt SUCCEEDED
    UNPAID --> FAILED: last attempt failed (retry allowed)
    FAILED --> PAID: retry succeeded
    UNPAID --> EXPIRED: window elapsed
    FAILED --> EXPIRED
    EXPIRED --> PAID: late payment
    VOIDED --> PAID: late payment
    PAID --> PARTIALLY_REFUNDED
    PAID --> REFUNDED
    PARTIALLY_REFUNDED --> REFUNDED
  }
  state COD {
    [*] --> COD_PENDING
    COD_PENDING --> COLLECTED_BY_COURIER: delivered (tracking / settlement API / ADMIN)
    COLLECTED_BY_COURIER --> SETTLED: courier settlement recorded
    COD_PENDING --> VOIDED: cancelled / RTO / lost (nothing collected)
    SETTLED --> PARTIALLY_REFUNDED: manual refund after return
    SETTLED --> REFUNDED
    COLLECTED_BY_COURIER --> PARTIALLY_REFUNDED
    COLLECTED_BY_COURIER --> REFUNDED
  }
```

- Switching ONLINE → COD on a `FAILED`/`UNPAID` order sets `payment_method = COD`,
  `payment_status = COD_PENDING` (phone already verified at checkout), and closes open online
  attempts. It works while the gateway is down; a retry answers 503 then.
- ADMIN manual override (COD only): `COD_PENDING → COLLECTED_BY_COURIER`,
  `COLLECTED_BY_COURIER → SETTLED` with a required reference/note; audited.
- `PARTIALLY_REFUNDED`/`REFUNDED` are computed from `refunded_total` vs `paid_total`
  (COD: vs collected amount) when a refund completes.
- An unpaid ONLINE order that is cancelled → `VOIDED`.

### Payment attempt (`payments.status`, ONLINE)

```mermaid
stateDiagram-v2
  [*] --> CREATED
  CREATED --> PENDING: redirected to gateway
  CREATED --> FAILED: gateway gave no payment page
  CREATED --> CANCELLED
  CREATED --> EXPIRED
  PENDING --> SUCCEEDED: webhook / callback verified via verify API
  PENDING --> FAILED: gateway says failed / declined
  PENDING --> CANCELLED: customer cancelled on gateway / superseded by retry / switch to COD
  PENDING --> EXPIRED: window elapsed and verify API confirms not paid
  FAILED --> SUCCEEDED: late confirmation (rare, verified) → see "late payment"
  EXPIRED --> SUCCEEDED: late confirmation → see "late payment"
  CANCELLED --> SUCCEEDED: late confirmation → see "late payment"
```

- Neither the browser's return nor a webhook alone marks a payment SUCCEEDED: both only make
  us ask the gateway's verify API, server to server.
- Amount and currency must match the order total, else `FAILED` + Sentry alert.

#### Late payments

A customer can finish paying on a page we had already given up **[ASSUMPTION]**. The attempt
becomes `SUCCEEDED`; what happens to the order depends on its state:

| Order | Result |
|---|---|
| Cancelled because the window closed, stock still there | Restored: `LATE_PAYMENT_RESTORED` to `PENDING_CONFIRMATION`, `PAID`, stock sold again, `requires_manual_review` |
| Cancelled otherwise, or stock gone | Stays `CANCELLED`, payment status `PAID`; attempt marked `NEEDS_REFUND` |
| Switched to COD | Unchanged; attempt marked `NEEDS_REFUND` |
| Already paid by another attempt | Unchanged; this attempt keeps its status (an order has one `SUCCEEDED` attempt) and is marked `NEEDS_REFUND` |

`NEEDS_REFUND` is the attempt's `failure_code`, and each one alerts Sentry. The refunds phase
works through them; until then staff refund in the gateway's own portal.

---

## 3. Fulfillment task

```mermaid
stateDiagram-v2
  [*] --> WAITING: created when order enters the stage's waiting status
  WAITING --> CLAIMED: staff claims / ADMIN assigns
  CLAIMED --> WAITING: released (by claimer or ADMIN)
  CLAIMED --> DONE: stage completed
  CLAIMED --> REJECTED: VERIFY mismatch (new PICK task round+1)
  CLAIMED --> BLOCKED: issue reported (out of stock / damaged) → order ON_HOLD
  BLOCKED --> CLAIMED: issue resolved or hold released, same assignee resumes
  WAITING --> BLOCKED: ADMIN holds the order
  BLOCKED --> WAITING: hold released, nobody had it (or they may no longer do it)
  BLOCKED --> CANCELLED: items changed or order cancelled
  WAITING --> CANCELLED: order cancelled
  CLAIMED --> CANCELLED: order cancelled, or its items changed (a new PICK task follows)
```

- Claim uses `UPDATE … SET status='CLAIMED', assigned_to=:me WHERE id=:id AND status='WAITING'`
  under the order's row lock — the losing claimer gets `409 ALREADY_CLAIMED`. Two people can never hold the same order.
- A re-pick task after mismatch is created already `CLAIMED` by the original picker if
  they are still active; otherwise `WAITING` and the order returns to `CONFIRMED`.
- Claims do not expire automatically; tasks claimed longer than the stage SLA appear on the
  dashboard and ADMIN can release/reassign. **[ASSUMPTION]**

---

## 4. Shipment

```mermaid
stateDiagram-v2
  [*] --> PENDING_BOOKING: packer submits package details
  PENDING_BOOKING --> BOOKED: courier accepted, tracking no. stored
  PENDING_BOOKING --> BOOKING_FAILED: courier error / timeout
  BOOKING_FAILED --> PENDING_BOOKING: ADMIN retries (same or changed courier)
  BOOKED --> CANCELLED: cancelled before handover
  BOOKING_FAILED --> CANCELLED: order cancelled or picked again
  BOOKED --> HANDED_OVER: manifest handover / first courier scan
  HANDED_OVER --> IN_TRANSIT
  IN_TRANSIT --> OUT_FOR_DELIVERY
  OUT_FOR_DELIVERY --> DELIVERED
  OUT_FOR_DELIVERY --> DELIVERY_FAILED
  DELIVERY_FAILED --> REATTEMPT_REQUESTED: ADMIN decision
  REATTEMPT_REQUESTED --> OUT_FOR_DELIVERY
  DELIVERY_FAILED --> RTO_IN_TRANSIT: ADMIN decision / courier auto-RTO
  IN_TRANSIT --> RTO_IN_TRANSIT
  RTO_IN_TRANSIT --> RETURNED_TO_ORIGIN: received at warehouse
  IN_TRANSIT --> LOST
```

Reverse (customer return) shipments: `PENDING_BOOKING → BOOKED → PICKED_UP → IN_TRANSIT →
DELIVERED (to us)`, or `PICKUP_FAILED` (customer unavailable) → re-book or switch to drop-off.

- Courier status codes map to these through `courier_status_mappings`; unknown codes are
  logged to `courier_unmapped_statuses` and **do not change** the status.
- Shipment transitions drive order transitions (`HANDED_OVER → HANDED_TO_COURIER`, etc.)
  through domain events, so the two machines stay consistent but separate.
- Out-of-order tracking events (e.g. a late IN_TRANSIT after OUT_FOR_DELIVERY) never move
  a status backwards; they are stored as events only.

---

## 5. Return

```mermaid
stateDiagram-v2
  [*] --> REQUESTED: customer / ADMIN creates
  REQUESTED --> APPROVED
  REQUESTED --> REJECTED
  REQUESTED --> CANCELLED: customer withdraws
  APPROVED --> PICKUP_SCHEDULED: reverse pickup booked
  APPROVED --> AWAITING_DROP_OFF: customer drop-off
  APPROVED --> RESOLUTION_PENDING: no return needed (keep item, lost, minor damage)
  PICKUP_SCHEDULED --> IN_TRANSIT: picked up
  PICKUP_SCHEDULED --> AWAITING_DROP_OFF: pickup failed, switch method
  AWAITING_DROP_OFF --> RECEIVED
  IN_TRANSIT --> RECEIVED
  [*] --> IN_TRANSIT: RTO auto-created (courier returning parcel)
  RECEIVED --> INSPECTED: per-item restock / write-off recorded
  INSPECTED --> RESOLUTION_PENDING
  RESOLUTION_PENDING --> COMPLETED: refunds completed and/or exchange order created
  APPROVED --> CANCELLED: customer never ships within N days
```

- `INSPECTED` records `qty_restocked` (→ `RETURN_RESTOCK` movement) and `qty_written_off`
  (→ `DAMAGED_WRITE_OFF` movement) per item.
- Partial outcomes: inspection may accept fewer items than requested; the refund is
  computed only for accepted quantities (rejected items are sent back or disposed by
  policy, recorded in the note).
- `COMPLETED` requires all linked refunds `COMPLETED` and any exchange order created.
- Full workflow, refund maths and screens: [11-workflows.md §8](11-workflows.md#8-returns).

---

## 6. ONLINE vs COD at a glance

| Step | ONLINE | COD |
|---|---|---|
| Place order | OTP required (unless verified logged-in phone); status PENDING_PAYMENT, payment UNPAID | OTP required (unless verified logged-in phone); PENDING_CONFIRMATION, payment COD_PENDING |
| Confirmation | Only after PAID | Immediately in ADMIN queue (flagged orders need elevated permission) |
| Courier COD amount | 0 | Order total (updated on edits before booking) |
| Delivered | payment stays PAID | COD_PENDING → COLLECTED_BY_COURIER |
| Settlement | — | COLLECTED_BY_COURIER → SETTLED |
| Cancellation | Refund via gateway (or manual if gateway lacks refunds) | No money moved; VOIDED |
| RTO | Refund (policy decides shipping fee) | VOIDED; risk profile `returned_rto + 1` |
| Return after delivery | Gateway refund | Manual refund (bank/JazzCash/Easypaisa), after or regardless of settlement |

---

## 7. Staff users

```mermaid
stateDiagram-v2
  [*] --> INVITED: invite (no password yet)
  [*] --> ACTIVE: seeded SUPER_ADMIN
  INVITED --> ACTIVE: ACCEPT_INVITE (invitee sets a password)
  INVITED --> DEACTIVATED: DEACTIVATE
  ACTIVE --> DEACTIVATED: DEACTIVATE
  DEACTIVATED --> ACTIVE: REACTIVATE (has a password)
  DEACTIVATED --> INVITED: REACTIVATE_INVITE (never set one)
```

**Built in Phase 3** (`staff-user.machine.ts`, `entity_type = STAFF_USER`). All actors
are `STAFF`: SUPER_ADMIN (`staff.manage`) for deactivate/reactivate, the invitee for
`ACCEPT_INVITE`. Guards in `StaffService`: nobody deactivates themselves
(`SELF_ACTION_FORBIDDEN`), and the last active SUPER_ADMIN cannot be deactivated or lose
the role (`LAST_SUPER_ADMIN`, serialized with a transaction-level advisory lock so two
super admins deactivating each other at once leave one active). Entering `DEACTIVATED`
revokes every session and bumps `perms_version` in the same request, so access ends at
the next request. Reactivating needs a fresh sign-in; a reactivated invitee gets a new
invite link from "Send access link".

---

## 8. Categories

`DRAFT → PUBLISHED` (`PUBLISH`) and `PUBLISHED → DRAFT` (`UNPUBLISH`), by `STAFF` with
`catalog.manage`. **Built in Phase 5** (`category.machine.ts`, `entity_type = CATEGORY`).
Guard in `CategoriesService`: publishing needs the required Urdu fields (`URDU_REQUIRED`),
and a published category cannot lose them.

---

## 9. Products and variants

**Built in Phase 7** (`product.machine.ts`). All transitions are by `STAFF` with
`catalog.manage`.

| Product (`entity_type = PRODUCT`) | Event | Guard |
|---|---|---|
| `DRAFT → PUBLISHED` | `PUBLISH` | `productIssues()` is empty (`PRODUCT_NOT_READY`) |
| `PUBLISHED → DRAFT` | `UNPUBLISH` | |
| `DRAFT`, `PUBLISHED → ARCHIVED` | `ARCHIVE` | |
| `ARCHIVED → DRAFT` | `RESTORE` | |

| Variant (`entity_type = PRODUCT_VARIANT`) | Event | Guard |
|---|---|---|
| `ACTIVE → DISABLED` | `DISABLE` | A published product keeps an active variant (`PRODUCT_NOT_READY`) |
| `DISABLED → ACTIVE` | `ENABLE` | |

## 10. Messages (`message_logs.status`)

| From | To | Event | By |
|---|---|---|---|
| QUEUED | SENT | `SEND` | JOB (the provider accepted it), WEBHOOK |
| QUEUED, SENT | DELIVERED | `DELIVER` | WEBHOOK (JOB from QUEUED) |
| QUEUED, SENT | FAILED | `FAIL` | JOB (from QUEUED), WEBHOOK |
| QUEUED, SENT | UNDELIVERED | `UNDELIVER` | WEBHOOK |

`DELIVERED`, `FAILED` and `UNDELIVERED` are final. Delivery reports arrive in any order, and
sometimes before the worker has recorded the send: a report that does not fit the current
status is recorded in `webhook_events` as `IGNORED`. When an SMS counts as not arrived:
[07 §3](07-integrations.md#3-sms-and-whatsapp).
