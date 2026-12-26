import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AccessTokenService } from './access-token.service';
import { AuthCookies } from './auth-cookies';
import { CustomerAccessService } from './customer-access.service';
import { SessionStore } from './session.store';
import { StaffAccessService } from './staff-access.service';
import { AuthGuard } from './auth.guard';

/**
 * Token, session and access primitives plus the global auth guard. Sign-in flows live
 * in modules/auth; staff accounts and roles in modules/staff.
 */
@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    AccessTokenService,
    AuthCookies,
    CustomerAccessService,
    SessionStore,
    StaffAccessService,
    AuthGuard,
    { provide: APP_GUARD, useExisting: AuthGuard },
  ],
  exports: [
    AccessTokenService,
    AuthCookies,
    SessionStore,
    StaffAccessService,
    CustomerAccessService,
    AuthGuard,
  ],
})
export class AuthCoreModule {}
