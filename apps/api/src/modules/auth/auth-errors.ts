import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import { DomainError } from '../../core/http/domain-error';

export function invalidCredentials(): DomainError {
  return new DomainError(
    ErrorCode.INVALID_CREDENTIALS,
    'The sign-in details are not correct',
    HttpStatus.UNAUTHORIZED,
  );
}

export function accountLocked(until: Date | null): DomainError {
  return new DomainError(
    ErrorCode.ACCOUNT_LOCKED,
    'Too many wrong passwords. Try again later or reset your password.',
    HttpStatus.LOCKED,
    until ? [{ field: 'lockedUntil', message: until.toISOString() }] : undefined,
  );
}

export function sessionExpired(): DomainError {
  return new DomainError(
    ErrorCode.SESSION_EXPIRED,
    'Your session has ended. Sign in again.',
    HttpStatus.UNAUTHORIZED,
  );
}

export function linkInvalid(): DomainError {
  return new DomainError(
    ErrorCode.LINK_INVALID,
    'This link is invalid or has expired',
    HttpStatus.BAD_REQUEST,
  );
}
