export interface AuditedOptions {
  /** entity_type in audit_logs and the action prefix, e.g. `store_settings` → `store_settings.update`. */
  entityType: string;
  /** Properties left out of snapshots and diffs (version and timestamps are always left out). */
  exclude?: string[];
  /**
   * Personal data: these properties are stored masked, since audit_logs can never be
   * changed or erased (docs/11-workflows.md §10). Which ones changed is still recorded.
   */
  mask?: Record<string, (value: string) => string>;
}

const registry = new Map<unknown, AuditedOptions>();

/**
 * Marks an entity whose inserts, updates and deletes the AuditSubscriber records,
 * in the same transaction. Only changes made through the entity manager or a
 * repository (save, remove, softRemove) are seen: `update()`/`delete()` and query
 * builder writes bypass subscribers, so audited entities are changed with `save()`.
 */
export function Audited(options: AuditedOptions): ClassDecorator {
  return (target) => {
    registry.set(target, options);
  };
}

/** Options of an @Audited entity class (TypeORM metadata.target), or undefined. */
export function auditedOptions(target: unknown): AuditedOptions | undefined {
  return registry.get(target);
}
