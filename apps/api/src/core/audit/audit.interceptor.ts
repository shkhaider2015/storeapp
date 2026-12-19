import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as Sentry from '@sentry/nestjs';
import type { Request } from 'express';
import { from, mergeMap, type Observable } from 'rxjs';
import { scrubUrl } from '../logging/scrub-url';
import { AUDIT_ACTION, type AuditActionMeta } from './audit.decorator';
import { AuditService } from './audit.service';

/**
 * Records handlers marked with @Audit() after they succeed. The action has already
 * happened by then, so a failure to write the entry is reported, not returned.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditActionMeta | undefined>(
      AUDIT_ACTION,
      context.getHandler(),
    );
    if (!meta || context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request>();

    return next
      .handle()
      .pipe(mergeMap((result: unknown) => from(this.write(meta, req).then(() => result))));
  }

  private async write(meta: AuditActionMeta, req: Request): Promise<void> {
    const params = req.params as Record<string, string | undefined>;
    try {
      await this.audit.record({
        action: meta.action,
        entityType: meta.entityType ?? null,
        entityId: meta.entityIdParam ? (params[meta.entityIdParam] ?? null) : null,
        metadata: { method: req.method, path: scrubUrl(req.originalUrl) },
      });
    } catch (err) {
      this.logger.error({ err, action: meta.action }, 'Failed to write audit entry');
      Sentry.captureException(err);
    }
  }
}
