import { SetMetadata } from '@nestjs/common';

export const IDEMPOTENT = Symbol('idempotent');

/**
 * Requires an `Idempotency-Key` header. A retry with the same key and body replays
 * the first response; the same key with a different body is rejected
 * (docs/01-architecture.md §4).
 */
export const Idempotent = () => SetMetadata(IDEMPOTENT, true);
