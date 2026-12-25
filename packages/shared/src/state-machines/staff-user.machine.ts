import { ActorType } from '../enums/actor-type';
import { StaffUserStatus } from '../enums/statuses';
import { defineStateMachine } from './types';

const { STAFF } = ActorType;
const S = StaffUserStatus;

/**
 * Staff account status. Invitees become ACTIVE by setting a password through the invite
 * link (the invitee is the actor). Only SUPER_ADMIN deactivates or reactivates (the
 * service checks `staff.manage`); a reactivated invitee who never set a password goes
 * back to INVITED.
 */
export const staffUserMachine = defineStateMachine<StaffUserStatus>({
  name: 'staff-user',
  statuses: Object.values(StaffUserStatus),
  initial: [S.INVITED, S.ACTIVE],
  terminal: [],
  transitions: [
    { from: S.INVITED, to: S.ACTIVE, event: 'ACCEPT_INVITE', actors: [STAFF] },
    { from: S.INVITED, to: S.DEACTIVATED, event: 'DEACTIVATE', actors: [STAFF] },
    { from: S.ACTIVE, to: S.DEACTIVATED, event: 'DEACTIVATE', actors: [STAFF] },
    { from: S.DEACTIVATED, to: S.ACTIVE, event: 'REACTIVATE', actors: [STAFF] },
    { from: S.DEACTIVATED, to: S.INVITED, event: 'REACTIVATE_INVITE', actors: [STAFF] },
  ],
});
