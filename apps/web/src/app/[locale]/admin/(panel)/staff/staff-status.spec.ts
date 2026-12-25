import { StaffUserStatus } from '@storeapp/shared';
import { staffStatusActions } from './staff-status';

describe('staffStatusActions (from the shared transition table)', () => {
  it('offers deactivate for active and invited staff, reactivate for deactivated', () => {
    expect(staffStatusActions(StaffUserStatus.ACTIVE)).toEqual(['deactivate']);
    expect(staffStatusActions(StaffUserStatus.INVITED)).toEqual(['deactivate']);
    expect(staffStatusActions(StaffUserStatus.DEACTIVATED)).toEqual(['reactivate']);
  });
});
