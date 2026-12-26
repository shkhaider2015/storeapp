import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaModule } from '../media/media.module';
import { WebCacheModule } from '../web-cache/web-cache.module';
import { SettingsService } from './settings.service';
import { StoreSettings } from './store-settings.entity';

/** The store_settings singleton and its cache (api and worker). */
@Module({
  imports: [TypeOrmModule.forFeature([StoreSettings]), MediaModule, WebCacheModule],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
