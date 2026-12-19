import { redact } from './redaction';

/** Who acted, as recorded in audit_logs (status_history has no GUEST). */
export const AuditActorType = {
  STAFF: 'STAFF',
  CUSTOMER: 'CUSTOMER',
  GUEST: 'GUEST',
  SYSTEM: 'SYSTEM',
  WEBHOOK: 'WEBHOOK',
  JOB: 'JOB',
} as const;
export type AuditActorType = (typeof AuditActorType)[keyof typeof AuditActorType];

export interface FieldChange {
  before: unknown;
  after: unknown;
}

function comparable(value: unknown): string {
  return JSON.stringify(value instanceof Date ? value.toISOString() : (value ?? null));
}

/**
 * Field-level diff for audit entries. Values are compared as stored, then redacted, so a
 * changed password or token is recorded as changed without revealing either value.
 */
export function auditDiff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
): Record<string, FieldChange> {
  const b = before ?? {};
  const a = after ?? {};
  const changed: Record<string, FieldChange> = {};
  for (const key of new Set([...Object.keys(b), ...Object.keys(a)])) {
    if (comparable(b[key]) !== comparable(a[key])) {
      changed[key] = { before: b[key] ?? null, after: a[key] ?? null };
    }
  }
  return redact(changed);
}
