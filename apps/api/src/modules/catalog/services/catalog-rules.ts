import { HttpStatus } from '@nestjs/common';
import { type BilingualFieldRule, ErrorCode, missingUrduFields } from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';

/**
 * Serializes changes to the category tree and to attribute assignments until the
 * transaction ends: moves rewrite whole subtrees, and role checks read ancestors and
 * descendants. Rare admin work, so one lock is enough.
 */
export async function lockCatalogStructure(manager: EntityManager): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock(hashtext('catalog_structure'))`);
}

/**
 * Taken by product changes that depend on the structure (a product's attributes come from
 * its category). They run side by side, but not while the structure changes.
 */
export async function lockCatalogStructureShared(manager: EntityManager): Promise<void> {
  await manager.query(`SELECT pg_advisory_xact_lock_shared(hashtext('catalog_structure'))`);
}

/** A 409 for a value that must be unique (slug, code). */
export function takenField(field: string, message: string): DomainError {
  return DomainError.conflict(ErrorCode.CONFLICT, message, [{ field, rules: ['unique'], message }]);
}

export function versionConflict(): DomainError {
  return DomainError.conflict(
    ErrorCode.VERSION_CONFLICT,
    'This was changed by someone else. Reload and try again.',
  );
}

/** Refuses to publish (or keep published) a record with missing Urdu text (CLAUDE.md rule 23). */
export function assertUrduComplete(record: object, rules: readonly BilingualFieldRule[]): void {
  const missing = missingUrduFields(record, rules);
  if (!missing.length) return;
  throw new DomainError(
    ErrorCode.URDU_REQUIRED,
    'Fill in the Urdu fields before publishing',
    HttpStatus.BAD_REQUEST,
    missing.map((field) => ({ field, rules: ['urduRequired'], message: 'Urdu is required' })),
  );
}

/** True when `ids` lists exactly the ids in `current`, each once, in any order. */
export function sameIds(ids: readonly string[], current: readonly string[]): boolean {
  const wanted = new Set(ids);
  return (
    wanted.size === ids.length &&
    ids.length === current.length &&
    current.every((id) => wanted.has(id))
  );
}

/** Copies the properties that were sent (`undefined` = leave as is). */
export function assignDefined<T extends object>(target: T, changes: Partial<T>): void {
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined) (target as Record<string, unknown>)[key] = value;
  }
}
