import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import type { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { DomainError } from '../http/domain-error';
import { CSRF_COOKIE, CSRF_HEADER } from './auth.constants';

/**
 * Double-submit check (docs/01-architecture.md §5): the `X-CSRF-Token` header must equal
 * the non-httpOnly CSRF cookie. A cross-site page can make the browser send cookies but
 * cannot read them, so it cannot produce the header.
 */
export function assertCsrf(req: Request): void {
  const cookie = (req.cookies as Record<string, string | undefined> | undefined)?.[CSRF_COOKIE];
  const header = req.get(CSRF_HEADER);
  if (!cookie || !header || !safeEqual(cookie, header)) {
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
