import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ShippingZone } from '../shipping/entities/shipping-zone.entity';
import { AdminCitiesController } from './admin-cities.controller';
import { CitiesService } from './cities.service';
import { City } from './entities/city.entity';
import { StoreCitiesController } from './store-cities.controller';

/** Cities. The `shipping` module owns the zones they belong to. */
@Module({
  imports: [TypeOrmModule.forFeature([City, ShippingZone])],
  providers: [CitiesService],
  exports: [CitiesService],
})
export class GeographyModule {}

/** `/store/cities` and `/admin/cities` (api only). */
@Module({
  imports: [GeographyModule],
  controllers: [StoreCitiesController, AdminCitiesController],
})
export class GeographyHttpModule {}
