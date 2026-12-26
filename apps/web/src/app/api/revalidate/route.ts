import { INTERNAL_KEY_HEADER, isWebCacheTag } from '@storeapp/shared';
import { revalidateTag } from 'next/cache';
import { type NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { serverEnv } from '@/lib/env';

const empty = (status: number) => new NextResponse(null, { status });
const digest = (text: string) => createHash('sha256').update(text).digest();

/**
 * Drops cached API data by tag. Called by the API's worker after the catalog or settings
 * change (docs/01-architecture.md §7), with the secret both servers share.
 */
export async function POST(request: NextRequest) {
  const secret = serverEnv().internalApiSecret;
  const given = request.headers.get(INTERNAL_KEY_HEADER);
  if (!secret || !given || !timingSafeEqual(digest(given), digest(secret))) return empty(403);

  const body = (await request.json().catch(() => null)) as { tags?: unknown } | null;
  const tags = body?.tags;
  if (!Array.isArray(tags) || !tags.length || !tags.every(isWebCacheTag)) return empty(400);

  // Expire at once: a price that just changed must not be shown one more time.
  for (const tag of new Set(tags)) revalidateTag(tag, { expire: 0 });
  return empty(204);
}
