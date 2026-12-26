import { type DomainEvent } from '../../../core/state-machine/transaction.service';

/**
 * An order waits for our confirmation for the first time: cash on delivery was chosen at
 * checkout. Orders that get there later (paid, switched) publish `status.changed.order`.
 */
export class OrderPlacedEvent implements DomainEvent {
  static readonly NAME = 'order.placed';
  readonly name = OrderPlacedEvent.NAME;

  constructor(readonly orderId: string) {}
}

/** Staff confirmed an order with a courier. Fulfillment (Phase 13) starts its first task here. */
export class OrderConfirmedEvent implements DomainEvent {
  static readonly NAME = 'order.confirmed';
  readonly name = OrderConfirmedEvent.NAME;

  constructor(
    readonly orderId: string,
    readonly courierId: string,
  ) {}
}

/** Staff changed an order. The customer hears about a new total or gets the link again. */
export class OrderEditedEvent implements DomainEvent {
  static readonly NAME = 'order.edited';
  readonly name = OrderEditedEvent.NAME;

  constructor(
    readonly orderId: string,
    readonly editId: string,
    readonly totalChanged: boolean,
    readonly contactPhoneChanged: boolean,
  ) {}
}
