import { INTERNAL_KEY_HEADER } from '@storeapp/shared';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

const digest = (text: string) => createHash('sha256').update(text).digest();

/**
 * True for reads by the web server. It renders pages for every visitor from one address,
 * so the per-IP limit would count them all as one client.
 */
export function isInternalRead(request: Request, secret: string | undefined): boolean {
  if (!secret || request.method !== 'GET') return false;
  const given = request.headers[INTERNAL_KEY_HEADER];
  return typeof given === 'string' && timingSafeEqual(digest(given), digest(secret));
}
