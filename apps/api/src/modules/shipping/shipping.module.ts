import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GeographyModule } from '../geography/geography.module';
import { SettingsModule } from '../settings/settings.module';
import { AdminShippingZonesController } from './controllers/admin-shipping-zones.controller';
import { ShippingZone } from './entities/shipping-zone.entity';
import { ShippingFeesService } from './services/shipping-fees.service';
import { ShippingZonesService } from './services/shipping-zones.service';

/** Shipping zones and delivery fees. */
@Module({
  imports: [TypeOrmModule.forFeature([ShippingZone]), GeographyModule, SettingsModule],
  providers: [ShippingZonesService, ShippingFeesService],
  exports: [ShippingZonesService, ShippingFeesService],
})
export class ShippingModule {}

/** `/admin/shipping/zones` (api only). */
@Module({ imports: [ShippingModule], controllers: [AdminShippingZonesController] })
export class ShippingAdminModule {}
