import { type DomainEvent } from '../../../core/state-machine/transaction.service';

/** A shipment waits to be booked: the first time, or again after a failure. */
export class BookingRequestedEvent implements DomainEvent {
  static readonly NAME = 'shipment.booking_requested';
  readonly name = BookingRequestedEvent.NAME;

  constructor(
    readonly shipmentId: string,
    /** Calls made so far: tells one request from the next. */
    readonly attempts: number,
  ) {}
}

/** The courier has the booking (or its new version), and its label is not here yet. */
export class LabelNeededEvent implements DomainEvent {
  static readonly NAME = 'shipment.label_needed';
  readonly name = LabelNeededEvent.NAME;

  constructor(
    readonly shipmentId: string,
    readonly revision: number,
  ) {}
}
