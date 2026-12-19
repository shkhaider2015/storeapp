import { Module } from '@nestjs/common';
import { APP_FILTER, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { IdempotencyInterceptor } from '../idempotency/idempotency.interceptor';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { EnvelopeInterceptor } from './envelope.interceptor';
import { createValidationPipe } from './validation';

/**
 * Global HTTP behaviour. Interceptor order matters: idempotency wraps the envelope,
 * so a replayed response is exactly the stored, already-enveloped body.
 */
@Module({
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
  ],
})
export class HttpModule {}
