import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CitiesService } from './cities.service';
import { City } from './entities/city.entity';
import { StoreCitiesController } from './store-cities.controller';

/** Cities. Shipping zones and their admin screens join them in Phase 10. */
@Module({
  imports: [TypeOrmModule.forFeature([City])],
  providers: [CitiesService],
  exports: [CitiesService],
})
export class GeographyModule {}

@Module({ imports: [GeographyModule], controllers: [StoreCitiesController] })
export class GeographyHttpModule {}
