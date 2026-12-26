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
