/**
 * `public`: immutable media, readable by anyone through the CDN.
 * `private`: originals, return photos, labels, exports; never served directly.
 */
export type StorageBucket = 'public' | 'private';

export interface StoredObject {
  key: string;
  body: Buffer;
  contentType: string;
  cacheControl?: string;
}

/**
 * Object storage behind an interface (CLAUDE.md rule 18): business code never imports a
 * concrete provider. The module picks S3 (SeaweedFS in development) or the mock by
 * STORAGE_PROVIDER. Signed URLs for private objects join with the first feature that
 * shows one.
 */
export interface StorageService {
  readonly name: string;
  /** False when credentials are missing: every operation then fails with NOT_CONFIGURED. */
  readonly configured: boolean;
  put(bucket: StorageBucket, object: StoredObject): Promise<void>;
  /** Rejects when the object does not exist. */
  get(bucket: StorageBucket, key: string): Promise<Buffer>;
  /** Deleting a missing object succeeds. */
  delete(bucket: StorageBucket, key: string): Promise<void>;
  list(bucket: StorageBucket, prefix: string): Promise<string[]>;
  /** Address of an object in the public bucket. */
  publicUrl(key: string): string;
  /** Rejects when the buckets can't be reached. */
  check(): Promise<void>;
}

export const STORAGE_SERVICE = Symbol('STORAGE_SERVICE');
