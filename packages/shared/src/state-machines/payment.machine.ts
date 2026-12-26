import { ActorType } from '../enums/actor-type';
import { PaymentAttemptStatus, PaymentStatus } from '../enums/statuses';
import { defineStateMachine, type Transition } from './types';

const { STAFF, CUSTOMER, SYSTEM, WEBHOOK, JOB } = ActorType;
const P = PaymentStatus;
const GATEWAY = [WEBHOOK, JOB, SYSTEM] as const;
const ANYONE_CANCELLING = [STAFF, CUSTOMER, SYSTEM, JOB] as const;

const paymentTransitions: Transition<PaymentStatus>[] = [
  // ONLINE
  { from: P.UNPAID, to: P.PAID, event: 'PAYMENT_SUCCEEDED', actors: GATEWAY },
  { from: P.UNPAID, to: P.FAILED, event: 'PAYMENT_FAILED', actors: GATEWAY },
  { from: P.FAILED, to: P.PAID, event: 'PAYMENT_SUCCEEDED', actors: GATEWAY },
  { from: P.UNPAID, to: P.EXPIRED, event: 'PAYMENT_EXPIRED', actors: [JOB] },
  { from: P.FAILED, to: P.EXPIRED, event: 'PAYMENT_EXPIRED', actors: [JOB] },
  // Late payment after expiry/cancellation: restored or auto-refunded (docs/03 §2)
  { from: P.EXPIRED, to: P.PAID, event: 'LATE_PAYMENT_SUCCEEDED', actors: GATEWAY },
  { from: P.VOIDED, to: P.PAID, event: 'LATE_PAYMENT_SUCCEEDED', actors: GATEWAY },
  { from: P.UNPAID, to: P.COD_PENDING, event: 'SWITCH_TO_COD', actors: [CUSTOMER] },
  { from: P.FAILED, to: P.COD_PENDING, event: 'SWITCH_TO_COD', actors: [CUSTOMER] },
  { from: P.UNPAID, to: P.VOIDED, event: 'ORDER_CANCELLED', actors: ANYONE_CANCELLING },
  { from: P.FAILED, to: P.VOIDED, event: 'ORDER_CANCELLED', actors: ANYONE_CANCELLING },

  // COD (ADMIN override allowed with a reference; audited)
  {
    from: P.COD_PENDING,
    to: P.COLLECTED_BY_COURIER,
    event: 'COD_COLLECTED',
    actors: [WEBHOOK, JOB, STAFF],
  },
  { from: P.COLLECTED_BY_COURIER, to: P.SETTLED, event: 'COD_SETTLED', actors: [JOB, STAFF] },
  {
    from: P.COD_PENDING,
    to: P.VOIDED,
    event: 'VOID',
    actors: [STAFF, CUSTOMER, SYSTEM, WEBHOOK, JOB],
  },

  // Refunds (computed from refunded vs paid/collected totals when a refund completes)
  ...([P.PAID, P.COLLECTED_BY_COURIER, P.SETTLED] as const).flatMap(
    (from) =>
      [
        {
          from,
          to: P.PARTIALLY_REFUNDED,
          event: 'PARTIAL_REFUND_COMPLETED',
          actors: [SYSTEM, WEBHOOK, STAFF],
        },
        { from, to: P.REFUNDED, event: 'REFUND_COMPLETED', actors: [SYSTEM, WEBHOOK, STAFF] },
      ] satisfies Transition<PaymentStatus>[],
  ),
  {
    from: P.PARTIALLY_REFUNDED,
    to: P.REFUNDED,
    event: 'REFUND_COMPLETED',
    actors: [SYSTEM, WEBHOOK, STAFF],
  },
];

/** Order-level payment status (`orders.payment_status`). */
export const paymentMachine = defineStateMachine<PaymentStatus>({
  name: 'payment',
  statuses: Object.values(PaymentStatus),
  initial: [P.UNPAID, P.COD_PENDING],
  terminal: [P.REFUNDED],
  transitions: paymentTransitions,
});

const A = PaymentAttemptStatus;

/** One online payment attempt (`payments.status`). */
export const paymentAttemptMachine = defineStateMachine<PaymentAttemptStatus>({
  name: 'payment-attempt',
  statuses: Object.values(PaymentAttemptStatus),
  initial: [A.CREATED],
  terminal: [A.SUCCEEDED],
  transitions: [
    { from: A.CREATED, to: A.PENDING, event: 'REDIRECTED', actors: [SYSTEM] },
    { from: A.CREATED, to: A.FAILED, event: 'SESSION_FAILED', actors: [SYSTEM] },
    { from: A.PENDING, to: A.SUCCEEDED, event: 'SUCCEEDED', actors: GATEWAY },
    { from: A.PENDING, to: A.FAILED, event: 'FAILED', actors: GATEWAY },
    // CREATED: the server stopped before it had the gateway's answer.
    ...([A.CREATED, A.PENDING] as const).flatMap(
      (from) =>
        [
          {
            from,
            to: A.CANCELLED,
            event: 'CANCELLED',
            actors: [STAFF, CUSTOMER, SYSTEM, WEBHOOK, JOB],
          },
          { from, to: A.EXPIRED, event: 'EXPIRED', actors: [JOB] },
        ] satisfies Transition<PaymentAttemptStatus>[],
    ),
    // The customer paid on a page that we had already given up.
    ...([A.FAILED, A.EXPIRED, A.CANCELLED] as const).map(
      (from): Transition<PaymentAttemptStatus> => ({
        from,
        to: A.SUCCEEDED,
        event: 'LATE_CONFIRMATION',
        actors: GATEWAY,
      }),
    ),
  ],
});
