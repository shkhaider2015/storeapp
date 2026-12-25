import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import { map, type Observable } from 'rxjs';
import { CursorPage, Paginated } from './paginated';

/** Wraps successful responses: `{ data }`, or `{ data, meta }` for Paginated lists. */
@Injectable()
export class EnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    return next.handle().pipe(
      map((value: unknown) => {
        if (value instanceof StreamableFile) return value;
        if (value instanceof Paginated) return { data: value.items, meta: value.meta };
        if (value instanceof CursorPage) {
          return { data: value.items, meta: { nextCursor: value.nextCursor } };
        }
        return { data: value ?? null };
      }),
    );
  }
}
