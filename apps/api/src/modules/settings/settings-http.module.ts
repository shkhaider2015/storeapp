import { Module } from '@nestjs/common';
import { AdminSettingsController } from './admin-settings.controller';
import { SettingsController } from './settings.controller';
import { SettingsModule } from './settings.module';

/** `/store/settings` and `/admin/settings/*` (api process only). */
@Module({
  imports: [SettingsModule],
  controllers: [SettingsController, AdminSettingsController],
})
export class SettingsHttpModule {}
