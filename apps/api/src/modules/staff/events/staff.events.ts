import { type DomainEvent } from '../../../core/state-machine/transaction.service';

/** A staff user was invited; the auth module emails them an invite link. */
export class StaffInvitedEvent implements DomainEvent {
  static readonly NAME = 'staff.invited';
  readonly name = StaffInvitedEvent.NAME;
  constructor(readonly staffUserId: string) {}
}

/**
 * SUPER_ADMIN asked for a new link for a staff user: a password reset link, or a fresh
 * invite if the user never accepted theirs.
 */
export class StaffLinkRequestedEvent implements DomainEvent {
  static readonly NAME = 'staff.link_requested';
  readonly name = StaffLinkRequestedEvent.NAME;
  constructor(readonly staffUserId: string) {}
}
