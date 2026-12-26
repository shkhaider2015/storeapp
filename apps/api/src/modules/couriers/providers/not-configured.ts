import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import { DomainError } from '../../../core/http/domain-error';

/** What a courier without credentials (or without an implementation yet) answers. */
export function courierNotConfigured(): Promise<never> {
  return Promise.reject(
    new DomainError(
      ErrorCode.NOT_CONFIGURED,
      'This courier is not configured',
      HttpStatus.SERVICE_UNAVAILABLE,
    ),
  );
}
