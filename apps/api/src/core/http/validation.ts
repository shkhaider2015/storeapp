import { HttpStatus, ValidationPipe, type ValidationError } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import { DomainError, type ErrorDetail } from './domain-error';

function flatten(errors: ValidationError[], parent = ''): ErrorDetail[] {
  return errors.flatMap((e) => {
    const field = parent ? `${parent}.${e.property}` : e.property;
    const own: ErrorDetail[] = e.constraints
      ? [
          {
            field,
            rules: Object.keys(e.constraints),
            message: Object.values(e.constraints).join('; '),
          },
        ]
      : [];
    return [...own, ...flatten(e.children ?? [], field)];
  });
}

/** Global DTO validation (docs/conventions/backend.md). */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    // Field values are not echoed back: they may contain PII or secrets.
    validationError: { target: false, value: false },
    exceptionFactory: (errors) =>
      new DomainError(
        ErrorCode.VALIDATION_FAILED,
        'Validation failed',
        HttpStatus.BAD_REQUEST,
        flatten(errors),
      ),
  });
}
