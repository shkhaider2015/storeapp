import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppConfig } from '../../core/config/app-config.service';
import { QueuesModule } from '../../core/queues/queues.module';
import { AdminCouriersController } from './controllers/admin-couriers.controller';
import { CourierCityCoverage } from './entities/courier-city-coverage.entity';
import { Courier } from './entities/courier.entity';
import { CourierCitySyncProcessor } from './processors/courier-city-sync.processor';
import {
  COURIER_PROVIDERS,
  type CourierProvider,
  type CourierProviders,
} from './providers/courier-provider.interface';
import { MockCourierProvider } from './providers/mock/mock-courier.provider';
import { PostExCourierProvider } from './providers/postex/postex-courier.provider';
import { TcsCourierProvider } from './providers/tcs/tcs-courier.provider';
import { CourierCitySync } from './services/courier-city-sync.service';
import { CourierCoverageService } from './services/courier-coverage.service';
import { CouriersService } from './services/couriers.service';

function createCourierProviders(config: AppConfig): CourierProviders {
  const providers: CourierProvider[] = [
    new MockCourierProvider(config.get('MOCK_COURIER')),
    new PostExCourierProvider(),
    new TcsCourierProvider(),
  ];
  return new Map(providers.map((provider) => [provider.code, provider]));
}

/**
 * Couriers behind their `CourierProvider` (api and worker): which cities they serve, and
 * later booking, labels and tracking. Business code asks `CouriersService`, never a provider.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Courier, CourierCityCoverage]), QueuesModule],
  providers: [
    { provide: COURIER_PROVIDERS, inject: [AppConfig], useFactory: createCourierProviders },
    CouriersService,
    CourierCoverageService,
    CourierCitySync,
  ],
  exports: [COURIER_PROVIDERS, CouriersService, CourierCoverageService, CourierCitySync],
})
export class CouriersModule {}

/** `/admin/couriers` (api only). */
@Module({ imports: [CouriersModule], controllers: [AdminCouriersController] })
export class CouriersAdminModule {}

/** The nightly city sync (worker only). */
@Module({ imports: [CouriersModule, QueuesModule], providers: [CourierCitySyncProcessor] })
export class CouriersWorkerModule {}
