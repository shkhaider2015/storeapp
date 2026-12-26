import { ErrorCode } from '@storeapp/shared';
import { DomainError } from './domain-error';

/** A 409 for a value that must be unique (slug, code, name). */
export function takenField(field: string, message: string): DomainError {
  return DomainError.conflict(ErrorCode.CONFLICT, message, [{ field, rules: ['unique'], message }]);
}

export function versionConflict(): DomainError {
  return DomainError.conflict(
    ErrorCode.VERSION_CONFLICT,
    'This was changed by someone else. Reload and try again.',
  );
}

/** Copies the properties that were sent (`undefined` = leave as is). */
export function assignDefined<T extends object>(target: T, changes: Partial<T>): void {
  for (const [key, value] of Object.entries(changes)) {
    if (value !== undefined) (target as Record<string, unknown>)[key] = value;
  }
}
