import { AuditActorType, businessDayStart } from '@storeapp/shared';
import { type AuditFilters } from '@/features/audit/audit-api';

/** What the filter bar holds; days are Karachi calendar days (YYYY-MM-DD). */
export interface AuditFilterValues {
  fromDay?: string;
  toDay?: string;
  actorType?: AuditActorType;
  action?: string;
  entityType?: string;
  entityId?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** API query from the filter bar: Karachi days become instants, the "to" day is inclusive. */
export function toAuditQuery(values: AuditFilterValues): AuditFilters {
  const text = (value?: string) => value?.trim() || undefined;
  const entityId = text(values.entityId);
  return {
    from: values.fromDay ? businessDayStart(values.fromDay) : undefined,
    to: values.toDay ? businessDayStart(values.toDay, 1) : undefined,
    actorType: values.actorType,
    action: text(values.action),
    entityType: text(values.entityType),
    entityId: entityId && UUID.test(entityId) ? entityId : undefined,
  };
}

export const ACTOR_TYPES = Object.values(AuditActorType);
