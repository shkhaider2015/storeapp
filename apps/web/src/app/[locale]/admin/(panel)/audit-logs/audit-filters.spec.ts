import { AuditActorType } from '@storeapp/shared';
import { toAuditQuery } from './audit-filters';

describe('toAuditQuery', () => {
  it('turns Karachi days into instants, with the "to" day inclusive', () => {
    expect(toAuditQuery({ fromDay: '2026-12-01', toDay: '2026-12-25' })).toMatchObject({
      // Karachi is UTC+5: local midnight is 19:00 UTC the day before.
      from: '2026-11-30T19:00:00.000Z',
      to: '2026-12-25T19:00:00.000Z',
    });
  });

  it('trims text and drops empty filters', () => {
    expect(
      toAuditQuery({ action: '  role.create ', entityType: ' ', actorType: AuditActorType.STAFF }),
    ).toEqual({
      from: undefined,
      to: undefined,
      actorType: AuditActorType.STAFF,
      action: 'role.create',
      entityType: undefined,
      entityId: undefined,
    });
  });

  it('sends a record ID only when it is a UUID (the API would reject anything else)', () => {
    const id = '0b8e7c5d-1f2a-4e3b-9c6d-7a8b9c0d1e2f';
    expect(toAuditQuery({ entityId: ` ${id} ` }).entityId).toBe(id);
    expect(toAuditQuery({ entityId: '123' }).entityId).toBeUndefined();
  });
});
