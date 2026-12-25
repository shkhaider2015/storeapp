import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MediaModule } from '../media/media.module';
import { SettingsService } from './settings.service';
import { StoreSettings } from './store-settings.entity';

/** The store_settings singleton and its cache (api and worker). */
@Module({
  imports: [TypeOrmModule.forFeature([StoreSettings]), MediaModule],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
