import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { CouponsModule } from '../coupons/coupons.module';
import { SettingsModule } from '../settings/settings.module';
import { ShippingModule } from '../shipping/shipping.module';
import { PricingService } from './pricing.service';

/** What a cart or an order costs. */
@Module({
  imports: [CatalogModule, CouponsModule, ShippingModule, SettingsModule],
  providers: [PricingService],
  exports: [PricingService],
})
export class PricingModule {}
