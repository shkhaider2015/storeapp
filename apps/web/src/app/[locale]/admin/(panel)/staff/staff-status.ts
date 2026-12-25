import {
  ActorType,
  availableTransitions,
  StaffUserStatus,
  staffUserMachine,
} from '@storeapp/shared';

export type StaffStatusAction = 'deactivate' | 'reactivate';

/** Buttons for a staff status, from the shared transition table (never hand-written). */
export function staffStatusActions(status: StaffUserStatus): StaffStatusAction[] {
  const events = new Set(
    availableTransitions(staffUserMachine, status, ActorType.STAFF).map((t) => t.event),
  );
  const actions: StaffStatusAction[] = [];
  if (events.has('DEACTIVATE')) actions.push('deactivate');
  if (events.has('REACTIVATE') || events.has('REACTIVATE_INVITE')) actions.push('reactivate');
  return actions;
}

export const STAFF_STATUS_COLOR: Record<StaffUserStatus, string> = {
  [StaffUserStatus.INVITED]: 'processing',
  [StaffUserStatus.ACTIVE]: 'success',
  [StaffUserStatus.DEACTIVATED]: 'default',
};
