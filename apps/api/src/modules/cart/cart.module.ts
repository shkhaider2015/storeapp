import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogModule } from '../catalog/catalog.module';
import { CustomersModule } from '../customers/customers.module';
import { PricingModule } from '../pricing/pricing.module';
import { ShippingModule } from '../shipping/shipping.module';
import { CartCookie } from './cart-cookie';
import { StoreCartController } from './controllers/store-cart.controller';
import { CartItem } from './entities/cart-item.entity';
import { Cart } from './entities/cart.entity';
import { CartService } from './services/cart.service';
import { CustomerCartsStore } from './services/customer-carts.store';
import { GuestCartsStore } from './services/guest-carts.store';

/** Guest and customer carts, `/store/cart` (api only). */
@Module({
  imports: [
    TypeOrmModule.forFeature([Cart, CartItem]),
    CatalogModule,
    CustomersModule,
    PricingModule,
    ShippingModule,
  ],
  controllers: [StoreCartController],
  providers: [CartService, CartCookie, GuestCartsStore, CustomerCartsStore],
  exports: [CartService, CartCookie],
})
export class CartModule {}
