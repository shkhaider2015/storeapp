import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CustomersModule } from '../customers/customers.module';
import { EmailModule } from '../email/email.module';
import { MessagingModule } from '../messaging/messaging.module';
import { StaffModule } from '../staff/staff.module';
import { AccountSecurityController } from './controllers/account-security.controller';
import { CustomerAuthController } from './controllers/customer-auth.controller';
import { StaffAuthController } from './controllers/staff-auth.controller';
import { AuthToken } from './entities/auth-token.entity';
import { ContactLimiter } from './services/contact-limiter.service';
import { CustomerAuthService } from './services/customer-auth.service';
import { LinkTokenService } from './services/link-token.service';
import { OtpService } from './services/otp.service';
import { StaffAuthService } from './services/staff-auth.service';

/**
 * Sign-in flows of staff and customers: passwords, phone codes, email links and sessions.
 * Tokens, the session store and the guard are in core/auth.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([AuthToken]),
    StaffModule,
    EmailModule,
    CustomersModule,
    MessagingModule,
  ],
  controllers: [StaffAuthController, CustomerAuthController, AccountSecurityController],
  providers: [StaffAuthService, CustomerAuthService, OtpService, ContactLimiter, LinkTokenService],
  exports: [OtpService],
})
export class AuthModule {}
