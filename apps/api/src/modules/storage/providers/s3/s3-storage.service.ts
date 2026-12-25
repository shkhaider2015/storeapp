import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  paginateListObjectsV2,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from '@storeapp/shared';
import { type AppConfig } from '../../../../core/config/app-config.service';
import { DomainError } from '../../../../core/http/domain-error';
import {
  type StorageBucket,
  type StorageService,
  type StoredObject,
} from '../../storage-service.interface';

/** Any S3-compatible service: AWS S3, Cloudflare R2, DO Spaces, SeaweedFS (development). */
export class S3StorageService implements StorageService {
  readonly name = 's3';
  private readonly client: S3Client | null;
  private readonly buckets: Record<StorageBucket, string>;
  private readonly publicBaseUrl: string;

  constructor(config: AppConfig) {
    this.buckets = {
      public: config.get('S3_BUCKET_PUBLIC'),
      private: config.get('S3_BUCKET_PRIVATE'),
    };
    this.publicBaseUrl = (config.get('S3_PUBLIC_BASE_URL') ?? '').replace(/\/+$/, '');
    const accessKeyId = config.get('S3_ACCESS_KEY_ID');
    const secretAccessKey = config.get('S3_SECRET_ACCESS_KEY');
    this.client =
      accessKeyId && secretAccessKey
        ? new S3Client({
            endpoint: config.get('S3_ENDPOINT'),
            region: config.get('S3_REGION'),
            forcePathStyle: config.get('S3_FORCE_PATH_STYLE'),
            credentials: { accessKeyId, secretAccessKey },
            // The SDK's default extra checksums are not supported by every compatible server.
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
            requestHandler: { connectionTimeout: 5_000, requestTimeout: 30_000 },
          })
        : null;
  }

  get configured(): boolean {
    return this.client !== null;
  }

  async put(bucket: StorageBucket, object: StoredObject): Promise<void> {
    await this.s3().send(
      new PutObjectCommand({
        Bucket: this.buckets[bucket],
        Key: object.key,
        Body: object.body,
        ContentType: object.contentType,
        CacheControl: object.cacheControl,
      }),
    );
  }

  async get(bucket: StorageBucket, key: string): Promise<Buffer> {
    const result = await this.s3().send(
      new GetObjectCommand({ Bucket: this.buckets[bucket], Key: key }),
    );
    if (!result.Body) throw new Error('Storage returned an empty response');
    return Buffer.from(await result.Body.transformToByteArray());
  }

  async delete(bucket: StorageBucket, key: string): Promise<void> {
    await this.s3().send(new DeleteObjectCommand({ Bucket: this.buckets[bucket], Key: key }));
  }

  async list(bucket: StorageBucket, prefix: string): Promise<string[]> {
    const keys: string[] = [];
    const pages = paginateListObjectsV2(
      { client: this.s3() },
      { Bucket: this.buckets[bucket], Prefix: prefix },
    );
    for await (const page of pages) {
      for (const object of page.Contents ?? []) if (object.Key) keys.push(object.Key);
    }
    return keys;
  }

  publicUrl(key: string): string {
    return `${this.publicBaseUrl}/${key}`;
  }

  async check(): Promise<void> {
    const client = this.s3();
    await Promise.all(
      Object.values(this.buckets).map((Bucket) => client.send(new HeadBucketCommand({ Bucket }))),
    );
  }

  private s3(): S3Client {
    if (this.client) return this.client;
    throw new DomainError(
      ErrorCode.NOT_CONFIGURED,
      'File storage is not configured',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
