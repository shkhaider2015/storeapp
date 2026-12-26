import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthCookies } from '../../../core/auth/auth-cookies';
import { Audience } from '../../../core/auth/auth.constants';
import { CurrentCustomer, CustomerOnly } from '../../../core/auth/auth.decorators';
import { type AuthenticatedCustomer } from '../../../core/auth/authenticated-customer';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { AuthRateLimit } from '../../../core/throttling/auth-rate-limit.decorator';
import { CustomerProfileDto, toCustomerProfile } from '../../customers/dto/customer.dto';
import {
  ChangeEmailDto,
  ChangePhoneDto,
  ConfirmPhoneDto,
  CustomerSessionDto,
  SetCustomerPasswordDto,
} from '../dto/customer-auth.dto';
import { sessionExpiry } from '../issued-session';
import { CustomerAuthService } from '../services/customer-auth.service';

/** How the signed-in customer signs in: email, phone and password. */
@ApiTags('account')
@Controller('account')
@CustomerOnly()
@AuthRateLimit()
export class AccountSecurityController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly cookies: AuthCookies,
  ) {}

  @Post('email')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Add or change your email address',
    description:
      'Emails a link to the new address; it counts once POST /auth/customer/verify-email confirms it. ' +
      'An address of another account is refused there (`IDENTIFIER_IN_USE`).',
  })
  @ApiErrorResponses(400, 401, 403, 429)
  async changeEmail(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Body() body: ChangeEmailDto,
  ): Promise<null> {
    await this.auth.requestEmailChange(id, body.email, body.locale);
    return null;
  }

  @Post('phone')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Add or change your phone number',
    description: 'Texts a code to the new number; same limits as a sign-in code.',
  })
  @ApiErrorResponses(400, 401, 403, 429, 503)
  async changePhone(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Body() body: ChangePhoneDto,
  ): Promise<null> {
    await this.auth.requestPhoneChange(id, body.phone, body.locale);
    return null;
  }

  @Post('phone/verify')
  @HttpCode(200)
  @ApiOperation({ summary: 'Confirm the new phone number with the code' })
  @ApiEnvelopeResponse(CustomerProfileDto)
  @ApiErrorResponses(400, 401, 403, 409, 429)
  async confirmPhone(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Body() body: ConfirmPhoneDto,
  ): Promise<CustomerProfileDto> {
    return toCustomerProfile(await this.auth.confirmPhoneChange(id, body.phone, body.code));
  }

  @Post('password')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Set or change your password',
    description:
      'Needs the current password if there is one. Ends every other session and sets new cookies for this one.',
  })
  @ApiEnvelopeResponse(CustomerSessionDto)
  @ApiErrorResponses(400, 401, 403, 429)
  async changePassword(
    @CurrentCustomer() { id }: AuthenticatedCustomer,
    @Body() body: SetCustomerPasswordDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerSessionDto> {
    const session = await this.auth.changePassword(id, body.currentPassword, body.newPassword);
    this.cookies.setSession(res, Audience.CUSTOMER, session, true);
    return sessionExpiry(session);
  }
}
