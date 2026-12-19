import { ActorType } from '../enums/actor-type';
import { ReturnStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { STAFF, CUSTOMER, SYSTEM, WEBHOOK, JOB } = ActorType;
const R = ReturnStatus;
const COURIER = [WEBHOOK, JOB, STAFF] as const;

export const returnMachine = defineStateMachine<ReturnStatus>({
  name: 'return',
  statuses: Object.values(ReturnStatus),
  // RTO returns are auto-created already IN_TRANSIT (courier is bringing the parcel back).
  initial: [R.REQUESTED, R.IN_TRANSIT],
  terminal: [R.REJECTED, R.COMPLETED, R.CANCELLED],
  transitions: [
    { from: R.REQUESTED, to: R.APPROVED, event: 'APPROVE', actors: [STAFF] },
    { from: R.REQUESTED, to: R.REJECTED, event: 'REJECT', actors: [STAFF] },
    { from: R.REQUESTED, to: R.CANCELLED, event: 'WITHDRAW', actors: [CUSTOMER, STAFF] },
    {
      from: R.APPROVED,
      to: R.PICKUP_SCHEDULED,
      event: 'PICKUP_BOOKED',
      actors: [SYSTEM, JOB, STAFF],
    },
    {
      from: R.APPROVED,
      to: R.AWAITING_DROP_OFF,
      event: 'CHOOSE_DROP_OFF',
      actors: [STAFF, CUSTOMER],
    },
    { from: R.APPROVED, to: R.RESOLUTION_PENDING, event: 'NO_RETURN_NEEDED', actors: [STAFF] },
    { from: R.APPROVED, to: R.CANCELLED, event: 'NOT_SHIPPED_IN_TIME', actors: [JOB, STAFF] },
    { from: R.PICKUP_SCHEDULED, to: R.IN_TRANSIT, event: 'PICKED_UP', actors: COURIER },
    {
      from: R.PICKUP_SCHEDULED,
      to: R.AWAITING_DROP_OFF,
      event: 'SWITCH_TO_DROP_OFF',
      actors: [STAFF],
    },
    { from: R.AWAITING_DROP_OFF, to: R.RECEIVED, event: 'RECEIVE', actors: [STAFF] },
    { from: R.IN_TRANSIT, to: R.RECEIVED, event: 'RECEIVE', actors: [STAFF] },
    { from: R.RECEIVED, to: R.INSPECTED, event: 'INSPECT', actors: [STAFF] },
    {
      from: R.INSPECTED,
      to: R.RESOLUTION_PENDING,
      event: 'START_RESOLUTION',
      actors: [STAFF, SYSTEM],
    },
    { from: R.RESOLUTION_PENDING, to: R.COMPLETED, event: 'COMPLETE', actors: [SYSTEM, STAFF] },
  ],
});
