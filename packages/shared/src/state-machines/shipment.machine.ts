import { ActorType } from '../enums/actor-type';
import { ShipmentStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { STAFF, SYSTEM, WEBHOOK, JOB } = ActorType;
const S = ShipmentStatus;
/** Courier tracking (webhook or polling) or ADMIN's manual override. */
const COURIER = [WEBHOOK, JOB, STAFF] as const;
const BOOKING = [SYSTEM, JOB] as const;

/** Forward shipment: warehouse → customer. */
export const shipmentMachine = defineStateMachine<ShipmentStatus>({
  name: 'shipment',
  statuses: [
    S.PENDING_BOOKING,
    S.BOOKED,
    S.BOOKING_FAILED,
    S.HANDED_OVER,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.DELIVERED,
    S.DELIVERY_FAILED,
    S.REATTEMPT_REQUESTED,
    S.RTO_IN_TRANSIT,
    S.RETURNED_TO_ORIGIN,
    S.LOST,
    S.CANCELLED,
  ],
  initial: [S.PENDING_BOOKING],
  terminal: [S.DELIVERED, S.RETURNED_TO_ORIGIN, S.LOST, S.CANCELLED],
  transitions: [
    { from: S.PENDING_BOOKING, to: S.BOOKED, event: 'BOOKED', actors: BOOKING },
    { from: S.PENDING_BOOKING, to: S.BOOKING_FAILED, event: 'BOOKING_FAILED', actors: BOOKING },
    { from: S.BOOKING_FAILED, to: S.PENDING_BOOKING, event: 'RETRY_BOOKING', actors: [STAFF] },
    { from: S.BOOKED, to: S.CANCELLED, event: 'CANCEL', actors: [STAFF, SYSTEM] },
    // The order was cancelled or picked again before a booking worked
    { from: S.BOOKING_FAILED, to: S.CANCELLED, event: 'CANCEL', actors: [STAFF, SYSTEM] },
    { from: S.BOOKED, to: S.HANDED_OVER, event: 'HAND_OVER', actors: [STAFF] },
    { from: S.BOOKED, to: S.HANDED_OVER, event: 'COURIER_FIRST_SCAN', actors: [WEBHOOK, JOB] },
    { from: S.HANDED_OVER, to: S.IN_TRANSIT, event: 'COURIER_IN_TRANSIT', actors: COURIER },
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
    {
      from: S.DELIVERY_FAILED,
      to: S.REATTEMPT_REQUESTED,
      event: 'REQUEST_REATTEMPT',
      actors: [STAFF],
    },
    {
      from: S.REATTEMPT_REQUESTED,
      to: S.OUT_FOR_DELIVERY,
      event: 'COURIER_OUT_FOR_DELIVERY',
      actors: COURIER,
    },
    { from: S.DELIVERY_FAILED, to: S.RTO_IN_TRANSIT, event: 'RETURN_TO_ORIGIN', actors: [STAFF] },
    {
      from: S.DELIVERY_FAILED,
      to: S.RTO_IN_TRANSIT,
      event: 'COURIER_RTO_STARTED',
      actors: COURIER,
    },
    { from: S.IN_TRANSIT, to: S.RTO_IN_TRANSIT, event: 'COURIER_RTO_STARTED', actors: COURIER },
    { from: S.RTO_IN_TRANSIT, to: S.RETURNED_TO_ORIGIN, event: 'RTO_RECEIVED', actors: [STAFF] },
    { from: S.IN_TRANSIT, to: S.LOST, event: 'COURIER_LOST', actors: COURIER },
  ],
});

/** Reverse shipment: customer → warehouse (return pickups). */
export const reverseShipmentMachine = defineStateMachine<ShipmentStatus>({
  name: 'reverse-shipment',
  statuses: [
    S.PENDING_BOOKING,
    S.BOOKED,
    S.BOOKING_FAILED,
    S.PICKED_UP,
    S.PICKUP_FAILED,
    S.IN_TRANSIT,
    S.DELIVERED,
    S.LOST,
    S.CANCELLED,
  ],
  initial: [S.PENDING_BOOKING],
  terminal: [S.DELIVERED, S.LOST, S.CANCELLED],
  transitions: [
    { from: S.PENDING_BOOKING, to: S.BOOKED, event: 'BOOKED', actors: BOOKING },
    { from: S.PENDING_BOOKING, to: S.BOOKING_FAILED, event: 'BOOKING_FAILED', actors: BOOKING },
    { from: S.BOOKING_FAILED, to: S.PENDING_BOOKING, event: 'RETRY_BOOKING', actors: [STAFF] },
    { from: S.BOOKED, to: S.CANCELLED, event: 'CANCEL', actors: [STAFF, SYSTEM] },
    { from: S.BOOKED, to: S.PICKED_UP, event: 'COURIER_PICKED_UP', actors: COURIER },
    { from: S.BOOKED, to: S.PICKUP_FAILED, event: 'COURIER_PICKUP_FAILED', actors: COURIER },
    { from: S.PICKUP_FAILED, to: S.PENDING_BOOKING, event: 'REBOOK', actors: [STAFF] },
    // Switching the return to customer drop-off ends this shipment.
    { from: S.PICKUP_FAILED, to: S.CANCELLED, event: 'SWITCH_TO_DROP_OFF', actors: [STAFF] },
    { from: S.PICKED_UP, to: S.IN_TRANSIT, event: 'COURIER_IN_TRANSIT', actors: COURIER },
    { from: S.IN_TRANSIT, to: S.DELIVERED, event: 'COURIER_DELIVERED', actors: COURIER },
    { from: S.IN_TRANSIT, to: S.LOST, event: 'COURIER_LOST', actors: COURIER },
  ],
});
