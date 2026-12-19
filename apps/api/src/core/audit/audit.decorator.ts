import { SetMetadata } from '@nestjs/common';

export const AUDIT_ACTION = 'audit:action';

export interface AuditActionOptions {
  /** entity_type recorded with the action. */
  entityType?: string;
  /** Route parameter holding the entity id, e.g. `id`. */
  entityIdParam?: string;
}

export interface AuditActionMeta extends AuditActionOptions {
  action: string;
}

/**
 * Records a successful call of this handler in audit_logs as `action`. Use it for
 * actions that are not plain entity changes (login, export, courier booking, refund);
 * entity changes are recorded by the AuditSubscriber. Failed attempts that must be
 * audited (e.g. `auth.login_failed`) are recorded by the service with AuditService.
 */
export const Audit = (action: string, options: AuditActionOptions = {}) =>
  SetMetadata<string, AuditActionMeta>(AUDIT_ACTION, { action, ...options });
