import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import * as Sentry from '@sentry/nestjs';
import { ErrorCode } from '@storeapp/shared';
import type { Request, Response } from 'express';
import { ClsService } from 'nestjs-cls';
import { QueryFailedError } from 'typeorm';
import { DomainError, type ErrorDetail } from './domain-error';

interface ErrorBody {
  error: { code: string; message: string; details?: ErrorDetail[]; requestId: string };
}

const STATUS_CODES: Partial<Record<number, ErrorCode>> = {
  400: ErrorCode.BAD_REQUEST,
  401: ErrorCode.UNAUTHENTICATED,
  403: ErrorCode.FORBIDDEN,
  404: ErrorCode.NOT_FOUND,
  409: ErrorCode.CONFLICT,
  413: ErrorCode.PAYLOAD_TOO_LARGE,
  429: ErrorCode.RATE_LIMITED,
  503: ErrorCode.SERVICE_UNAVAILABLE,
};

/** Postgres unique_violation */
const PG_UNIQUE_VIOLATION = '23505';

/**
 * Maps every error to the standard error body (CLAUDE.md rule 26). Unexpected errors
 * become 500 INTERNAL_ERROR with a generic message and are reported to Sentry.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly cls: ClsService) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') throw exception;
    const res = host.switchToHttp().getResponse<Response>();
    const req = host.switchToHttp().getRequest<Request>();

    const { status, body } = this.toBody(exception);
    if (status >= 500) {
      this.logger.error({ err: exception, path: req.path }, 'Unhandled error');
      Sentry.captureException(exception);
    }
    if (!res.headersSent) res.status(status).json(body);
  }

  private toBody(exception: unknown): { status: number; body: ErrorBody } {
    const requestId = this.cls.getId() ?? 'unknown';
    const make = (status: number, code: string, message: string, details?: ErrorDetail[]) => ({
      status,
      body: { error: { code, message, ...(details?.length ? { details } : {}), requestId } },
    });

    if (exception instanceof DomainError) {
      return make(exception.status, exception.code, exception.message, exception.details);
    }
    if (exception instanceof ThrottlerException) {
      return make(HttpStatus.TOO_MANY_REQUESTS, ErrorCode.RATE_LIMITED, 'Too many requests');
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      if (status >= 500) {
        return make(
          status,
          STATUS_CODES[status] ?? ErrorCode.INTERNAL_ERROR,
          'Internal server error',
        );
      }
      return make(status, STATUS_CODES[status] ?? ErrorCode.BAD_REQUEST, exception.message);
    }
    if (
      exception instanceof QueryFailedError &&
      (exception.driverError as { code?: string } | undefined)?.code === PG_UNIQUE_VIOLATION
    ) {
      return make(HttpStatus.CONFLICT, ErrorCode.CONFLICT, 'The record already exists');
    }
    return make(
      HttpStatus.INTERNAL_SERVER_ERROR,
      ErrorCode.INTERNAL_ERROR,
      'Internal server error',
    );
  }
}
