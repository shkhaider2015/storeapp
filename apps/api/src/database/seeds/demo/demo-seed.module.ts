import { Module } from '@nestjs/common';
import { CoreModule } from '../../../core/core.module';
import { CatalogModule } from '../../../modules/catalog/catalog.module';
import { CouponsModule } from '../../../modules/coupons/coupons.module';
import { MediaModule } from '../../../modules/media/media.module';
import { ShippingModule } from '../../../modules/shipping/shipping.module';
import { StaffModule } from '../../../modules/staff/staff.module';
import { CatalogCacheModule } from '../../../modules/storefront/catalog-cache.module';

/** What seeding the demo catalogs needs: the services, no HTTP routes and no job processors. */
@Module({
  imports: [
    CoreModule.forRoot('worker'),
    StaffModule,
    CatalogModule,
    MediaModule,
    CatalogCacheModule,
    CouponsModule,
    ShippingModule,
  ],
})
export class DemoSeedModule {}
