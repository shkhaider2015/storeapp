import { type DomainEvent } from '../../../core/state-machine/transaction.service';

/** Variants of these products sold out or came back in stock. */
export class AvailabilityChangedEvent implements DomainEvent {
  static readonly NAME = 'inventory.availability_changed';
  readonly name = AvailabilityChangedEvent.NAME;
  constructor(readonly productIds: readonly string[]) {}
}
