import { Module } from '@nestjs/common';
import { SentryModule } from '@sentry/nestjs/setup';
import { CoreModule } from './core/core.module';
import { ThrottlingModule } from './core/throttling/throttling.module';
import { AuditViewerModule } from './modules/audit/audit-viewer.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogAdminModule } from './modules/catalog/catalog-admin.module';
import { HealthModule } from './modules/health/health.module';
import { InventoryAdminModule } from './modules/inventory/inventory.module';
import { MediaAdminModule } from './modules/media/media.module';
import { SettingsHttpModule } from './modules/settings/settings-http.module';
import { StaffAdminModule } from './modules/staff/staff-admin.module';
import { StorefrontModule } from './modules/storefront/storefront.module';

/** Root module of the HTTP process. Domain modules are added phase by phase. */
@Module({
  imports: [
    SentryModule.forRoot(),
    CoreModule.forRoot('api'),
    ThrottlingModule,
    HealthModule,
    SettingsHttpModule,
    AuthModule,
    StaffAdminModule,
    AuditViewerModule,
    CatalogAdminModule,
    MediaAdminModule,
    InventoryAdminModule,
    StorefrontModule,
  ],
})
export class AppModule {}
