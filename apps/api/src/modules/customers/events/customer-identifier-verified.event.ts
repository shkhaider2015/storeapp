import { type DomainEvent } from '../../../core/state-machine/transaction.service';

/**
 * A customer proved that an email address or phone number is theirs. Published after the
 * commit. From Phase 11 the orders module attaches guest orders with the same contact.
 */
export class CustomerIdentifierVerifiedEvent implements DomainEvent {
  static readonly NAME = 'customer.identifier_verified';
  readonly name = CustomerIdentifierVerifiedEvent.NAME;

  constructor(
    readonly customerId: string,
    readonly identifier: { email: string } | { phoneE164: string },
  ) {}
}
