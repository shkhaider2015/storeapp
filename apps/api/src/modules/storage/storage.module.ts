import { Module } from '@nestjs/common';
import { AppConfig } from '../../core/config/app-config.service';
import { MockStorageService } from './providers/mock/mock-storage.service';
import { S3StorageService } from './providers/s3/s3-storage.service';
import { STORAGE_SERVICE, type StorageService } from './storage-service.interface';

/** Object storage (api and worker). */
@Module({
  providers: [
    {
      provide: STORAGE_SERVICE,
      inject: [AppConfig],
      useFactory: (config: AppConfig): StorageService =>
        config.get('STORAGE_PROVIDER') === 'mock'
          ? new MockStorageService()
          : new S3StorageService(config),
    },
  ],
  exports: [STORAGE_SERVICE],
})
export class StorageModule {}
