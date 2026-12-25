import { ErrorCode } from '@storeapp/shared';
import { type AppConfig } from '../../../../core/config/app-config.service';
import { S3StorageService } from './s3-storage.service';

const service = (env: Record<string, unknown>) =>
  new S3StorageService({
    get: (key: string) =>
      ({ S3_REGION: 'us-east-1', S3_BUCKET_PUBLIC: 'media', S3_BUCKET_PRIVATE: 'private', ...env })[
        key
      ],
  } as unknown as AppConfig);

describe('S3StorageService', () => {
  it('without credentials says "not configured" instead of failing at boot', async () => {
    const storage = service({});
    expect(storage.configured).toBe(false);
    await expect(storage.get('private', 'x')).rejects.toMatchObject({
      code: ErrorCode.NOT_CONFIGURED,
      status: 503,
    });
  });

  it('builds public URLs from the CDN address, with or without a trailing slash', () => {
    for (const S3_PUBLIC_BASE_URL of ['https://cdn.example.com', 'https://cdn.example.com/']) {
      const storage = service({
        S3_ACCESS_KEY_ID: 'id',
        S3_SECRET_ACCESS_KEY: 'secret',
        S3_PUBLIC_BASE_URL,
      });
      expect(storage.configured).toBe(true);
      expect(storage.publicUrl('img/a/thumb-1.webp')).toBe(
        'https://cdn.example.com/img/a/thumb-1.webp',
      );
    }
  });
});
