import { ActorType } from '../enums/actor-type';
import { FulfillmentTaskStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { STAFF, CUSTOMER, SYSTEM, JOB } = ActorType;
const T = FulfillmentTaskStatus;
const ORDER_CANCELLERS = [STAFF, CUSTOMER, SYSTEM, JOB] as const;

export const fulfillmentTaskMachine = defineStateMachine<FulfillmentTaskStatus>({
  name: 'fulfillment-task',
  statuses: Object.values(FulfillmentTaskStatus),
  initial: [T.WAITING, T.CLAIMED],
  terminal: [T.DONE, T.REJECTED, T.CANCELLED],
  transitions: [
    { from: T.WAITING, to: T.CLAIMED, event: 'CLAIM', actors: [STAFF] },
    { from: T.CLAIMED, to: T.WAITING, event: 'RELEASE', actors: [STAFF] },
    { from: T.CLAIMED, to: T.DONE, event: 'COMPLETE', actors: [STAFF] },
    { from: T.CLAIMED, to: T.REJECTED, event: 'MISMATCH', actors: [STAFF] },
    { from: T.CLAIMED, to: T.BLOCKED, event: 'REPORT_ISSUE', actors: [STAFF] },
    { from: T.BLOCKED, to: T.CLAIMED, event: 'RESOLVE_ISSUE', actors: [STAFF] },
    // ADMIN held the order, and released it again
    { from: T.WAITING, to: T.BLOCKED, event: 'HOLD', actors: [STAFF] },
    { from: T.CLAIMED, to: T.BLOCKED, event: 'HOLD', actors: [STAFF] },
    { from: T.BLOCKED, to: T.CLAIMED, event: 'RESUME', actors: [STAFF] },
    { from: T.BLOCKED, to: T.WAITING, event: 'REQUEUE', actors: [STAFF] },
    // The items of the order changed: a new task starts over
    { from: T.WAITING, to: T.CANCELLED, event: 'ITEMS_CHANGED', actors: [STAFF] },
    { from: T.CLAIMED, to: T.CANCELLED, event: 'ITEMS_CHANGED', actors: [STAFF] },
    { from: T.BLOCKED, to: T.CANCELLED, event: 'ITEMS_CHANGED', actors: [STAFF] },
    { from: T.WAITING, to: T.CANCELLED, event: 'ORDER_CANCELLED', actors: ORDER_CANCELLERS },
    { from: T.CLAIMED, to: T.CANCELLED, event: 'ORDER_CANCELLED', actors: ORDER_CANCELLERS },
    { from: T.BLOCKED, to: T.CANCELLED, event: 'ORDER_CANCELLED', actors: ORDER_CANCELLERS },
  ],
});
