import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants';
import { ErrorCode } from '@storeapp/shared';
import type { Request, Response } from 'express';
import type Redis from 'ioredis';
import { createHash } from 'node:crypto';
import { catchError, from, mergeMap, type Observable, of, throwError } from 'rxjs';
import { DomainError } from '../http/domain-error';
import { REDIS } from '../redis/redis.module';
import { IDEMPOTENT } from './idempotent.decorator';

export const IDEMPOTENCY_HEADER = 'idempotency-key';
const KEY_FORMAT = /^[A-Za-z0-9_-]{16,128}$/;
const TTL_SECONDS = 24 * 60 * 60;

type Entry =
  | { state: 'processing'; hash: string }
  | { state: 'done'; hash: string; status: number; body: unknown; cookies?: string[] };

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const enabled = this.reflector.getAllAndOverride<boolean>(IDEMPOTENT, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!enabled || context.getType() !== 'http') return next.handle();

    const req = context.switchToHttp().getRequest<Request>();
    const res = context.switchToHttp().getResponse<Response>();
    const key = req.header(IDEMPOTENCY_HEADER);
    if (!key) {
      return throwError(
        () =>
          new DomainError(ErrorCode.IDEMPOTENCY_KEY_REQUIRED, 'Idempotency-Key header is required'),
      );
    }
    if (!KEY_FORMAT.test(key)) {
      return throwError(
        () =>
          new DomainError(
            ErrorCode.IDEMPOTENCY_KEY_INVALID,
            'Idempotency-Key must be 16-128 letters, digits, "-" or "_"',
          ),
      );
    }

    // Scoped by route and signed-in person, so nobody replays someone else's response.
    const route = `${req.method}:${(req.route as { path?: string } | undefined)?.path ?? req.path}`;
    const redisKey = `idem:${route}:${req.staff?.id ?? req.customer?.id ?? 'anonymous'}:${key}`;
    const hash = createHash('sha256')
      .update(JSON.stringify(req.body ?? null))
      .digest('hex');

    return from(this.claim(redisKey, hash)).pipe(
      mergeMap((existing) => {
        if (existing) return this.replay(existing, hash, res);
        // Nest applies the status after interceptors run, so derive it the same way.
        const status =
          this.reflector.get<number | undefined>(HTTP_CODE_METADATA, context.getHandler()) ??
          (req.method === 'POST' ? HttpStatus.CREATED : HttpStatus.OK);
        return next.handle().pipe(
          mergeMap((body) =>
            from(
              this.store(redisKey, { state: 'done', hash, status, body, cookies: cookiesOf(res) }),
            ).pipe(mergeMap(() => of(body))),
          ),
          // A failed request releases the key so the client can retry it.
          catchError((err: unknown) =>
            from(this.redis.del(redisKey)).pipe(mergeMap(() => throwError(() => err))),
          ),
        );
      }),
    );
  }

  /** Returns the existing entry, or null when this request now owns the key. */
  private async claim(redisKey: string, hash: string): Promise<Entry | null> {
    const entry: Entry = { state: 'processing', hash };
    const ok = await this.redis.set(redisKey, JSON.stringify(entry), 'EX', TTL_SECONDS, 'NX');
    if (ok === 'OK') return null;
    const raw = await this.redis.get(redisKey);
    // Expired between SET and GET: treat as in progress; the client retries.
    return raw ? (JSON.parse(raw) as Entry) : entry;
  }

  private replay(entry: Entry, hash: string, res: Response): Observable<unknown> {
    if (entry.hash !== hash) {
      return throwError(
        () =>
          new DomainError(
            ErrorCode.IDEMPOTENCY_KEY_REUSED,
            'Idempotency-Key was already used with a different request',
            HttpStatus.UNPROCESSABLE_ENTITY,
          ),
      );
    }
    if (entry.state === 'processing') {
      return throwError(() =>
        DomainError.conflict(
          ErrorCode.IDEMPOTENCY_REQUEST_IN_PROGRESS,
          'A request with this Idempotency-Key is still being processed',
        ),
      );
    }
    res.status(entry.status);
    // The first answer may never have arrived, and with it what gives access to the result.
    if (entry.cookies?.length) res.setHeader('Set-Cookie', entry.cookies);
    res.setHeader('Idempotent-Replayed', 'true');
    return of(entry.body);
  }

  private async store(redisKey: string, entry: Entry): Promise<void> {
    await this.redis.set(redisKey, JSON.stringify(entry), 'EX', TTL_SECONDS);
  }
}

/** Cookies the handler set. */
function cookiesOf(res: Response): string[] {
  const header = res.getHeader('Set-Cookie');
  return header === undefined ? [] : [header].flat().map(String);
}
