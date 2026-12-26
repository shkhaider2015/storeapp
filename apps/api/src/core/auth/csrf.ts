import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { DomainError } from '../http/domain-error';
import { CSRF_COOKIE, CSRF_HEADER, CUSTOMER_CSRF_COOKIE } from './auth.constants';

/**
 * Double-submit check (docs/01-architecture.md §5): the `X-CSRF-Token` header must equal a
 * readable CSRF cookie. A cross-site page can make the browser send cookies but cannot
 * read them, so it cannot produce the header. For a browser signed in as staff and as a
 * customer either cookie will do: both prove the request comes from our own pages.
 */
export function assertCsrf(req: Request): void {
  const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
  const header = req.get(CSRF_HEADER);
  const matches = [CSRF_COOKIE, CUSTOMER_CSRF_COOKIE].some((name) => {
    const cookie = cookies[name];
    return Boolean(cookie && header) && safeEqual(cookie!, header!);
  });
  if (!matches) {
    throw new DomainError(
      ErrorCode.CSRF_TOKEN_INVALID,
      'Missing or invalid CSRF token',
      HttpStatus.FORBIDDEN,
    );
  }
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
