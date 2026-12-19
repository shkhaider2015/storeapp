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

  static conflict(code: ErrorCode, message: string, details?: ErrorDetail[]): DomainError {
    return new DomainError(code, message, HttpStatus.CONFLICT, details);
  }
}
