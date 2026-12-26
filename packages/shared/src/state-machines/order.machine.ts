import { ActorType } from '../enums/actor-type';
import { OrderStatus } from '../enums/statuses';
import { defineStateMachine, type Transition } from './types';

const { STAFF, CUSTOMER, SYSTEM, WEBHOOK, JOB } = ActorType;
const S = OrderStatus;
/** Courier-driven changes: tracking webhooks/polling, or ADMIN's manual override. */
const COURIER = [WEBHOOK, JOB, STAFF] as const;

/** Statuses an ADMIN can cancel from: everything before HANDED_TO_COURIER. */
const STAFF_CANCELLABLE = [
  S.PENDING_PAYMENT,
  S.PENDING_CONFIRMATION,
  S.CONFIRMED,
  S.PICKING,
  S.PICKED,
  S.VERIFYING,
  S.VERIFIED,
  S.PACKING,
  S.READY_FOR_COURIER,
  S.ON_HOLD,
] as const;

/** Between the first pick and the handover: items changed there are picked again. */
const FULFILLMENT_STARTED = [
  S.PICKING,
  S.PICKED,
  S.VERIFYING,
  S.VERIFIED,
  S.PACKING,
  S.READY_FOR_COURIER,
] as const;

const transitions: Transition<OrderStatus>[] = [
  // Payment and confirmation
  {
    from: S.PENDING_PAYMENT,
    to: S.PENDING_CONFIRMATION,
    event: 'PAYMENT_SUCCEEDED',
    actors: [WEBHOOK, JOB, SYSTEM],
  },
  {
    from: S.PENDING_PAYMENT,
    to: S.PENDING_CONFIRMATION,
    event: 'SWITCH_TO_COD',
    actors: [CUSTOMER],
  },
  { from: S.PENDING_PAYMENT, to: S.CANCELLED, event: 'PAYMENT_WINDOW_EXPIRED', actors: [JOB] },
  { from: S.PENDING_PAYMENT, to: S.CANCELLED, event: 'CANCEL_BY_CUSTOMER', actors: [CUSTOMER] },
  { from: S.PENDING_CONFIRMATION, to: S.CONFIRMED, event: 'CONFIRM', actors: [STAFF] },
  {
    from: S.PENDING_CONFIRMATION,
    to: S.CANCELLED,
    event: 'CANCEL_BY_CUSTOMER',
    actors: [CUSTOMER],
  },
  {
    from: S.PENDING_CONFIRMATION,
    to: S.CANCELLED,
    event: 'COD_CONFIRMATION_TIMEOUT',
    actors: [JOB],
  },
  // Paid just after the payment window closed, and the items are still there (docs/03 §2)
  {
    from: S.CANCELLED,
    to: S.PENDING_CONFIRMATION,
    event: 'LATE_PAYMENT_RESTORED',
    actors: [WEBHOOK, JOB, SYSTEM],
  },

  // Fulfillment: -ED waits for the next stage, -ING is claimed
  { from: S.CONFIRMED, to: S.PICKING, event: 'CLAIM_PICK', actors: [STAFF] },
  { from: S.PICKING, to: S.CONFIRMED, event: 'RELEASE_PICK', actors: [STAFF] },
  { from: S.PICKING, to: S.PICKED, event: 'COMPLETE_PICK', actors: [STAFF] },
  { from: S.PICKED, to: S.VERIFYING, event: 'CLAIM_VERIFY', actors: [STAFF] },
  { from: S.VERIFYING, to: S.PICKED, event: 'RELEASE_VERIFY', actors: [STAFF] },
  { from: S.VERIFYING, to: S.PICKING, event: 'VERIFY_MISMATCH', actors: [STAFF] },
  { from: S.VERIFYING, to: S.VERIFIED, event: 'COMPLETE_VERIFY', actors: [STAFF] },
  { from: S.VERIFIED, to: S.PACKING, event: 'CLAIM_PACK', actors: [STAFF] },
  { from: S.PACKING, to: S.VERIFIED, event: 'RELEASE_PACK', actors: [STAFF] },
  { from: S.PACKING, to: S.READY_FOR_COURIER, event: 'COMPLETE_PACK', actors: [STAFF] },
  { from: S.READY_FOR_COURIER, to: S.HANDED_TO_COURIER, event: 'HAND_OVER', actors: [STAFF] },
  {
    from: S.READY_FOR_COURIER,
    to: S.HANDED_TO_COURIER,
    event: 'COURIER_FIRST_SCAN',
    actors: [WEBHOOK, JOB],
  },

  // A changed or cancelled booking needs a new label: back to the packing table
  { from: S.READY_FOR_COURIER, to: S.PACKING, event: 'REBOOK', actors: [STAFF] },

  // Holds (fulfillment issues or manual hold). The work goes on where it stopped; without a
  // task to go on with (nobody had it, or the items changed) the order is picked from the start
  ...([S.CONFIRMED, S.PICKING, S.VERIFYING, S.PACKING] as const).map(
    (from): Transition<OrderStatus> => ({ from, to: S.ON_HOLD, event: 'HOLD', actors: [STAFF] }),
  ),
  { from: S.ON_HOLD, to: S.CONFIRMED, event: 'RESUME', actors: [STAFF] },
  { from: S.ON_HOLD, to: S.PICKING, event: 'RESUME_PICK', actors: [STAFF] },
  { from: S.ON_HOLD, to: S.VERIFYING, event: 'RESUME_VERIFY', actors: [STAFF] },
  { from: S.ON_HOLD, to: S.PACKING, event: 'RESUME_PACK', actors: [STAFF] },
  // ADMIN changed the items after picking started: picked again (docs/11-workflows.md §6)
  ...FULFILLMENT_STARTED.map((from): Transition<OrderStatus> => ({
    from,
    to: S.CONFIRMED,
    event: 'EDIT_RESTART',
    actors: [STAFF],
  })),

  // Courier journey
  { from: S.HANDED_TO_COURIER, to: S.IN_TRANSIT, event: 'COURIER_IN_TRANSIT', actors: COURIER },
  {
    from: S.IN_TRANSIT,
    to: S.OUT_FOR_DELIVERY,
    event: 'COURIER_OUT_FOR_DELIVERY',
    actors: COURIER,
  },
  { from: S.OUT_FOR_DELIVERY, to: S.DELIVERED, event: 'COURIER_DELIVERED', actors: COURIER },
  {
    from: S.OUT_FOR_DELIVERY,
    to: S.DELIVERY_FAILED,
    event: 'COURIER_DELIVERY_FAILED',
    actors: COURIER,
  },
  { from: S.DELIVERY_FAILED, to: S.IN_TRANSIT, event: 'REATTEMPT', actors: [STAFF] },
  { from: S.DELIVERY_FAILED, to: S.RETURNING, event: 'RETURN_TO_ORIGIN', actors: [STAFF] },
  { from: S.DELIVERY_FAILED, to: S.RETURNING, event: 'COURIER_RTO_STARTED', actors: COURIER },
  { from: S.IN_TRANSIT, to: S.RETURNING, event: 'COURIER_RTO_STARTED', actors: COURIER },
  { from: S.RETURNING, to: S.RETURNED, event: 'RTO_RECEIVED', actors: [STAFF] },
  { from: S.RETURNED, to: S.PACKING, event: 'REDISPATCH', actors: [STAFF] },
  { from: S.IN_TRANSIT, to: S.LOST, event: 'COURIER_LOST', actors: COURIER },

  // ADMIN cancellation before HANDED_TO_COURIER
  ...STAFF_CANCELLABLE.map((from): Transition<OrderStatus> => ({
    from,
    to: S.CANCELLED,
    event: 'CANCEL',
    actors: [STAFF],
  })),
];

export const orderMachine = defineStateMachine<OrderStatus>({
  name: 'order',
  statuses: Object.values(OrderStatus),
  initial: [S.PENDING_PAYMENT, S.PENDING_CONFIRMATION],
  // CANCELLED is final too, except for a payment that arrives late.
  terminal: [S.DELIVERED, S.LOST],
  transitions,
});
