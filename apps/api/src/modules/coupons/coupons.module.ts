import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogModule } from '../catalog/catalog.module';
import { CustomersModule } from '../customers/customers.module';
import { GeographyModule } from '../geography/geography.module';
import { Order } from '../orders/entities/order.entity';
import { StaffModule } from '../staff/staff.module';
import { AdminCouponsController } from './controllers/admin-coupons.controller';
import { CouponCategory } from './entities/coupon-category.entity';
import { CouponProduct } from './entities/coupon-product.entity';
import { CouponRedemption } from './entities/coupon-redemption.entity';
import { Coupon } from './entities/coupon.entity';
import { CouponsService } from './services/coupons.service';

/** Coupons and their redemptions. */
@Module({
  imports: [
    TypeOrmModule.forFeature([Coupon, CouponCategory, CouponProduct, CouponRedemption, Order]),
    // The entities a coupon and the order that uses it point at.
    CatalogModule,
    CustomersModule,
    GeographyModule,
    StaffModule,
  ],
  providers: [CouponsService],
  exports: [CouponsService],
})
export class CouponsModule {}

/** `/admin/coupons` (api only). */
@Module({ imports: [CouponsModule], controllers: [AdminCouponsController] })
export class CouponsAdminModule {}
