import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { QueuesModule } from '../../core/queues/queues.module';
import { StorageModule } from '../storage/storage.module';
import { AdminImagesController } from './controllers/admin-images.controller';
import { Image } from './entities/image.entity';
import { ImagesProcessor } from './processors/images.processor';
import { ImageJobsListener } from './services/image-jobs';
import { ImageProcessingService } from './services/image-processing.service';
import { ImagesService } from './services/images.service';

/** Image records and uploads (api and worker). */
@Module({
  imports: [TypeOrmModule.forFeature([Image]), StorageModule, QueuesModule],
  providers: [ImagesService, ImageJobsListener],
  exports: [ImagesService],
})
export class MediaModule {}

/** `/admin/uploads/images` and `/admin/images` (api only). */
@Module({ imports: [MediaModule], controllers: [AdminImagesController] })
export class MediaAdminModule {}

/** Generates renditions and removes deleted files (worker only). */
@Module({
  imports: [MediaModule, StorageModule, QueuesModule],
  providers: [ImageProcessingService, ImagesProcessor],
})
export class MediaWorkerModule {}
