import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';

export interface ErrorDetail {
  field?: string;
  rules?: string[];
  message?: string;
  [key: string]: unknown;
}

/**
 * Error thrown by services. The global filter turns it into
 * `{ error: { code, message, details, requestId } }`. Messages must never
 * contain PII or secrets.
 */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = 'DomainError';
  }

  static notFound(message = 'Resource not found'): DomainError {
    return new DomainError(ErrorCode.NOT_FOUND, message, HttpStatus.NOT_FOUND);
  }

  /** A 400 for one field, in the shape of a class-validator failure so the web can map it. */
  static invalidField(field: string, rule: string, message: string): DomainError {
    return new DomainError(ErrorCode.VALIDATION_FAILED, message, HttpStatus.BAD_REQUEST, [
      { field, rules: [rule], message },
    ]);
  }

  static conflict(code: ErrorCode, message: string, details?: ErrorDetail[]): DomainError {
    return new DomainError(code, message, HttpStatus.CONFLICT, details);
  }
}
