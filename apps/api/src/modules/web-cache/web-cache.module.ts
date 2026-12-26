import { Module } from '@nestjs/common';
import { QueuesModule } from '../../core/queues/queues.module';
import { RevalidateProcessor } from './revalidate.processor';
import { WebCacheService } from './web-cache.service';

/** Queues refreshes of the web app's cached pages (api and worker). */
@Module({ imports: [QueuesModule], providers: [WebCacheService], exports: [WebCacheService] })
export class WebCacheModule {}

/** Sends them (worker only). */
@Module({ imports: [QueuesModule], providers: [RevalidateProcessor] })
export class WebCacheWorkerModule {}
