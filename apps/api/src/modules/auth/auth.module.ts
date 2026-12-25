import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailModule } from '../email/email.module';
import { StaffModule } from '../staff/staff.module';
import { StaffAuthController } from './controllers/staff-auth.controller';
import { AuthToken } from './entities/auth-token.entity';
import { LinkTokenService } from './services/link-token.service';
import { StaffAuthService } from './services/staff-auth.service';

/**
 * Sign-in flows: staff login, sessions, password reset and invites (customer sign-in
 * arrives in Phase 9). Tokens, sessions and the guard are in core/auth.
 */
@Module({
  imports: [TypeOrmModule.forFeature([AuthToken]), StaffModule, EmailModule],
  controllers: [StaffAuthController],
  providers: [StaffAuthService, LinkTokenService],
  exports: [LinkTokenService],
})
export class AuthModule {}
