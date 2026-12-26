import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CartModule } from '../cart/cart.module';
import { CodModule } from '../cod/cod.module';
import { CouponsModule } from '../coupons/coupons.module';
import { CustomersModule } from '../customers/customers.module';
import { GeographyModule } from '../geography/geography.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrdersModule } from '../orders/orders.module';
import { PaymentsModule } from '../payments/payments.module';
import { PricingModule } from '../pricing/pricing.module';
import { SettingsModule } from '../settings/settings.module';
import { CheckoutController } from './controllers/checkout.controller';
import { CheckoutService } from './services/checkout.service';
import { PhoneProofService } from './services/phone-proof.service';

/** `/store/checkout` (api only): the quote, the phone code and placing the order. */
@Module({
  imports: [
    AuthModule,
    CartModule,
    CodModule,
    CouponsModule,
    CustomersModule,
    GeographyModule,
    InventoryModule,
    OrdersModule,
    PaymentsModule,
    PricingModule,
    SettingsModule,
  ],
  controllers: [CheckoutController],
  providers: [CheckoutService, PhoneProofService],
})
export class CheckoutModule {}
