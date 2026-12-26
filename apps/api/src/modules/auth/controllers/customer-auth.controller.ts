import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthCookies } from '../../../core/auth/auth-cookies';
import { Audience, CustomerCookie } from '../../../core/auth/auth.constants';
import {
  CSRF_SCHEME,
  CustomerOrGuest,
  OptionalCustomer,
  Public,
} from '../../../core/auth/auth.decorators';
import { type AuthenticatedCustomer } from '../../../core/auth/authenticated-customer';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import { AuthRateLimit } from '../../../core/throttling/auth-rate-limit.decorator';
import { toCustomerProfile } from '../../customers/dto/customer.dto';
import {
  CodeLoginResultDto,
  CustomerLoginDto,
  CustomerLoginResultDto,
  CustomerSessionDto,
  ForgotCustomerPasswordDto,
  RegisterByEmailDto,
  RequestCodeDto,
  ResetWithCodeDto,
  ResetWithLinkDto,
  VerifyCodeDto,
  VerifyEmailDto,
  VerifyEmailResultDto,
} from '../dto/customer-auth.dto';
import { sessionExpiry } from '../issued-session';
import { CustomerAuthService } from '../services/customer-auth.service';

const cookie = (req: Request, name: string) =>
  (req.cookies as Record<string, string | undefined> | undefined)?.[name];

/**
 * Customer sign-up, sign-in and sessions. Tokens travel only in httpOnly cookies, separate
 * from the staff ones.
 */
@ApiTags('auth: customer')
@Controller('auth/customer')
export class CustomerAuthController {
  constructor(
    private readonly auth: CustomerAuthService,
    private readonly cookies: AuthCookies,
  ) {}

  @Post('register/email')
  @Public()
  @AuthRateLimit()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Sign up with an email address and a password',
    description:
      'Always answers 202 and emails the address: a confirmation link, or a note if it already has an account. ' +
      'Nobody can sign in before the link is opened. One email a minute, five an hour per address.',
  })
  @ApiErrorResponses(400, 429)
  async registerByEmail(@Body() body: RegisterByEmailDto): Promise<null> {
    await this.auth.registerByEmail(body);
    return null;
  }

  @Post('verify-email')
  @CustomerOrGuest()
  @AuthRateLimit()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Confirm an email address with the emailed link',
    description:
      'Needs the session of the account or its password (`PASSWORD_REQUIRED` when missing), because the link ' +
      'alone does not prove who made the account. With the password it also signs in.',
  })
  @ApiEnvelopeResponse(VerifyEmailResultDto)
  @ApiErrorResponses(400, 401, 403, 409, 423, 429)
  async verifyEmail(
    @Body() body: VerifyEmailDto,
    @OptionalCustomer() current: AuthenticatedCustomer | undefined,
    @Res({ passthrough: true }) res: Response,
  ): Promise<VerifyEmailResultDto> {
    const { customer, session } = await this.auth.verifyEmail(body.token, {
      customerId: current?.id,
      password: body.password,
    });
    if (session) this.cookies.setSession(res, Audience.CUSTOMER, session, true);
    return { customer: toCustomerProfile(customer), session: session && sessionExpiry(session) };
  }

  @Post('login')
  @Public()
  @AuthRateLimit()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Sign in with an email address or phone number, and a password',
    description:
      'Five wrong passwords lock password sign-in for 15 minutes (423). `EMAIL_NOT_VERIFIED` (403) means ' +
      'the password is right but the link was not opened yet; it is sent again.',
  })
  @ApiEnvelopeResponse(CustomerLoginResultDto)
  @ApiErrorResponses(400, 401, 403, 423, 429)
  async login(
    @Body() body: CustomerLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerLoginResultDto> {
    const { session, customer } = await this.auth.login(body.identifier, body.password);
    this.cookies.setSession(res, Audience.CUSTOMER, session, true);
    return { ...sessionExpiry(session), customer: toCustomerProfile(customer) };
  }

  @Post('otp/request')
  @Public()
  @AuthRateLimit()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Text a sign-in code to a phone',
    description:
      'Six digits, good for 5 minutes. One code a minute and five an hour per phone, twenty an hour per IP: ' +
      'then 429 `OTP_RATE_LIMITED` with `retryAfterSeconds` in `details`.',
  })
  @ApiErrorResponses(400, 429, 503)
  async requestCode(@Body() body: RequestCodeDto): Promise<null> {
    await this.auth.requestLoginCode(body.phone, body.locale);
    return null;
  }

  @Post('otp/verify')
  @Public()
  @AuthRateLimit()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Sign in with the code',
    description: 'Creates an account for a new number. Five wrong codes end the code.',
  })
  @ApiEnvelopeResponse(CodeLoginResultDto)
  @ApiErrorResponses(400, 403, 429)
  async verifyCode(
    @Body() body: VerifyCodeDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CodeLoginResultDto> {
    const { phone, code, locale } = body;
    const { session, customer, isNew } = await this.auth.loginWithCode(phone, code, locale);
    this.cookies.setSession(res, Audience.CUSTOMER, session, true);
    return { ...sessionExpiry(session), customer: toCustomerProfile(customer), isNew };
  }

  @Post('refresh')
  @Public()
  @HttpCode(200)
  @ApiSecurity(CSRF_SCHEME)
  @ApiOperation({
    summary: 'Swap the refresh cookie for new session cookies',
    description: 'Replaying an old refresh token ends the session (theft detection).',
  })
  @ApiEnvelopeResponse(CustomerSessionDto)
  @ApiErrorResponses(401, 403, 429)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CustomerSessionDto> {
    try {
      const session = await this.auth.refresh(cookie(req, CustomerCookie.REFRESH));
      this.cookies.setSession(res, Audience.CUSTOMER, session, false);
      return sessionExpiry(session);
    } catch (err) {
      this.cookies.clearSession(res, Audience.CUSTOMER);
      throw err;
    }
  }

  @Post('logout')
  @Public()
  @HttpCode(204)
  @ApiSecurity(CSRF_SCHEME)
  @ApiOperation({ summary: 'End this session and clear the cookies' })
  @ApiErrorResponses(403, 429)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(cookie(req, CustomerCookie.REFRESH), cookie(req, CustomerCookie.ACCESS));
    this.cookies.clearSession(res, Audience.CUSTOMER);
  }

  @Post('password/forgot')
  @Public()
  @AuthRateLimit()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Ask for a password reset link (email) or code (phone)',
    description: 'Always answers 202, whether or not there is an account.',
  })
  @ApiErrorResponses(400, 429, 503)
  async forgotPassword(@Body() body: ForgotCustomerPasswordDto): Promise<null> {
    const identifier = body.email ? { email: body.email } : { phoneE164: body.phone! };
    await this.auth.requestPasswordReset(identifier, body.locale);
    return null;
  }

  @Post('password/reset')
  @Public()
  @AuthRateLimit()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Set a new password with the emailed link',
    description: 'Ends every session of the account. Then sign in.',
  })
  @ApiErrorResponses(400, 429)
  async resetWithLink(@Body() body: ResetWithLinkDto): Promise<void> {
    await this.auth.resetPasswordWithLink(body.token, body.password);
  }

  @Post('password/reset-with-code')
  @Public()
  @AuthRateLimit()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Set a new password with the code sent to the phone',
    description: 'Ends every session of the account. Then sign in.',
  })
  @ApiErrorResponses(400, 429)
  async resetWithCode(@Body() body: ResetWithCodeDto): Promise<void> {
    await this.auth.resetPasswordWithCode(body.phone, body.code, body.password);
  }
}
