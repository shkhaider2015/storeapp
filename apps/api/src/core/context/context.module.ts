import { Global, Module } from '@nestjs/common';
import { AuditActorType } from '@storeapp/shared';
import type { Request, Response } from 'express';
import { ClsModule, type ClsService } from 'nestjs-cls';
import type { IncomingMessage } from 'node:http';
import { type RequestContextStore } from './request-context';
import { resolveRequestId } from './request-id';

const MAX_USER_AGENT = 512;

/**
 * Request-scoped context: request ID, actor, IP and user agent, read by logs, audit
 * logging and error responses. Auth (Phase 3) replaces the GUEST actor.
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
        setup: (cls: ClsService<RequestContextStore>, req: Request, res: Response) => {
          resolveRequestId(req, res);
          cls.set('actor', { type: AuditActorType.GUEST });
          cls.set('ip', req.ip);
          cls.set('userAgent', req.get('user-agent')?.slice(0, MAX_USER_AGENT));
        },
      },
    }),
  ],
})
export class ContextModule {}
