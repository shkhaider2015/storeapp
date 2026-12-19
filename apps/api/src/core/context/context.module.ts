import { Global, Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { resolveRequestId } from './request-id';

/**
 * Request-scoped context (request ID now; actor, IP and user agent from Phase 2/3),
 * read by logs, audit logging and error responses.
 */
@Global()
@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: IncomingMessage) => resolveRequestId(req),
        setup: (_cls, req: IncomingMessage, res: ServerResponse) => {
          resolveRequestId(req, res);
        },
      },
    }),
  ],
})
export class ContextModule {}
