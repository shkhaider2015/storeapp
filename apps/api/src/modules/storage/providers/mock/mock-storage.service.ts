import {
  type StorageBucket,
  type StorageService,
  type StoredObject,
} from '../../storage-service.interface';

/** Shared by every instance in the process, so an api and a worker under test see the same files. */
const objects = new Map<string, StoredObject>();
const id = (bucket: StorageBucket, key: string) => `${bucket}/${key}`;

/** Keeps objects in memory, for tests. Never used in production. */
export class MockStorageService implements StorageService {
  readonly name = 'mock';
  readonly configured = true;

  put(bucket: StorageBucket, object: StoredObject): Promise<void> {
    objects.set(id(bucket, object.key), object);
    return Promise.resolve();
  }

  get(bucket: StorageBucket, key: string): Promise<Buffer> {
    const object = this.find(bucket, key);
    return object ? Promise.resolve(object.body) : Promise.reject(new Error('Object not found'));
  }

  delete(bucket: StorageBucket, key: string): Promise<void> {
    objects.delete(id(bucket, key));
    return Promise.resolve();
  }

  list(bucket: StorageBucket, prefix: string): Promise<string[]> {
    const start = id(bucket, prefix);
    return Promise.resolve(
      [...objects.entries()].filter(([k]) => k.startsWith(start)).map(([, o]) => o.key),
    );
  }

  publicUrl(key: string): string {
    return `http://storage.mock/${key}`;
  }

  check(): Promise<void> {
    return Promise.resolve();
  }

  /** The stored object with its headers. */
  find(bucket: StorageBucket, key: string): StoredObject | undefined {
    return objects.get(id(bucket, key));
  }
}
