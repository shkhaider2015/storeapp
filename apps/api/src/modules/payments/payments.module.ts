import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import type Redis from 'ioredis';
import { AppConfig } from '../../core/config/app-config.service';
import { REDIS } from '../../core/redis/redis.module';
import { Order } from '../orders/entities/order.entity';
import { MockGatewayController } from './controllers/mock-gateway.controller';
import { Payment } from './entities/payment.entity';
import { PaymentTransaction } from './entities/payment-transaction.entity';
import { MockPaymentProvider } from './providers/mock/mock-payment.provider';
import { PAYMENT_PROVIDER, type PaymentProvider } from './providers/payment-provider.interface';
import { RapidPaymentProvider } from './providers/rapid/rapid-payment.provider';
import { PaymentAttemptsService } from './services/payment-attempts.service';
import { PaymentGateway } from './services/payment-gateway.service';

function createPaymentProvider(config: AppConfig, redis: Redis): PaymentProvider {
  switch (config.get('PAYMENT_PROVIDER')) {
    case 'rapid':
      return new RapidPaymentProvider();
    case 'mock':
      return new MockPaymentProvider(redis, config);
  }
}

/**
 * The payment gateway and the attempts to pay with it (api and worker). What a payment does
 * to its order is in the `orders` module, which uses this one.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Payment, PaymentTransaction, Order])],
  providers: [
    { provide: PAYMENT_PROVIDER, inject: [AppConfig, REDIS], useFactory: createPaymentProvider },
    PaymentGateway,
    PaymentAttemptsService,
  ],
  exports: [PAYMENT_PROVIDER, PaymentGateway, PaymentAttemptsService],
})
export class PaymentsModule {}

/** The mock gateway's payment page (api only); it answers 404 with a real gateway. */
@Module({ imports: [PaymentsModule], controllers: [MockGatewayController] })
export class PaymentsHttpModule {}
