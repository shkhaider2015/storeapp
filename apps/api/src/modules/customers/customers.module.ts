import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GeographyModule } from '../geography/geography.module';
import { AccountController } from './controllers/account.controller';
import { CustomerAddress } from './entities/customer-address.entity';
import { Customer } from './entities/customer.entity';
import { CustomerAddressesService } from './services/customer-addresses.service';
import { CustomerCredentialsService } from './services/customer-credentials.service';
import { CustomersService } from './services/customers.service';

/** Customer accounts and addresses. Sign-in is in the auth module. */
@Module({
  imports: [TypeOrmModule.forFeature([Customer, CustomerAddress]), GeographyModule],
  providers: [CustomersService, CustomerCredentialsService, CustomerAddressesService],
  exports: [CustomersService, CustomerCredentialsService, CustomerAddressesService],
})
export class CustomersModule {}

/** `/account` (api only). */
@Module({ imports: [CustomersModule], controllers: [AccountController] })
export class AccountModule {}
