import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthCookies } from '../../../core/auth/auth-cookies';
import { StaffCookie } from '../../../core/auth/auth.constants';
import {
  AllowPasswordChangeRequired,
  CSRF_SCHEME,
  CurrentStaff,
  Public,
  StaffOnly,
} from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { AuthRateLimit } from '../../../core/throttling/auth-rate-limit.decorator';
import {
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  SetPasswordWithLinkDto,
  StaffLoginDto,
  StaffLoginResultDto,
  StaffProfileDto,
  StaffSessionDto,
} from '../dto/staff-auth.dto';
import { type IssuedSession, StaffAuthService } from '../services/staff-auth.service';

const cookie = (req: Request, name: string) =>
  (req.cookies as Record<string, string | undefined> | undefined)?.[name];

/**
 * Staff sign-in and sessions. Tokens travel only in httpOnly cookies; the response body
 * carries expiry times so the web app knows when to refresh.
 */
@ApiTags('auth: staff')
@Controller('auth/staff')
export class StaffAuthController {
  constructor(
    private readonly auth: StaffAuthService,
    private readonly cookies: AuthCookies,
  ) {}

  @Post('login')
  @Public()
  @AuthRateLimit()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Sign in with email and password',
    description:
      'Sets the session cookies and a new CSRF cookie. Five wrong passwords lock the account for 15 minutes (423). ' +
      'If `user.passwordChangeRequired` is true, only /auth/staff/me, /password/change and /logout work until it is changed.',
  })
  @ApiEnvelopeResponse(StaffLoginResultDto)
  @ApiErrorResponses(400, 401, 403, 423, 429)
  async login(
    @Body() body: StaffLoginDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StaffLoginResultDto> {
    const { session, profile } = await this.auth.login(body.email, body.password);
    this.cookies.setStaffSession(res, session, true);
    return { ...expiry(session), user: profile };
  }

  @Post('refresh')
  @Public()
  @HttpCode(200)
  @ApiSecurity(CSRF_SCHEME)
  @ApiOperation({
    summary: 'Swap the refresh cookie for new session cookies',
    description: 'Replaying an old refresh token ends the session (theft detection).',
  })
  @ApiEnvelopeResponse(StaffSessionDto)
  @ApiErrorResponses(401, 403, 429)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StaffSessionDto> {
    try {
      const session = await this.auth.refresh(cookie(req, StaffCookie.REFRESH));
      this.cookies.setStaffSession(res, session, false);
      return expiry(session);
    } catch (err) {
      this.cookies.clearStaffSession(res);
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
    await this.auth.logout(cookie(req, StaffCookie.REFRESH), cookie(req, StaffCookie.ACCESS));
    this.cookies.clearStaffSession(res);
  }

  @Get('me')
  @StaffOnly()
  @AllowPasswordChangeRequired()
  @ApiOperation({ summary: 'The signed-in staff user and their effective permissions' })
  @ApiEnvelopeResponse(StaffProfileDto)
  @ApiErrorResponses(401, 429)
  me(@CurrentStaff() staff: AuthenticatedStaff): Promise<StaffProfileDto> {
    return this.auth.profile(staff);
  }

  @Post('password/change')
  @StaffOnly()
  @AllowPasswordChangeRequired()
  @AuthRateLimit()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Change your password',
    description: 'Ends every other session and sets new session cookies for this one.',
  })
  @ApiEnvelopeResponse(StaffSessionDto)
  @ApiErrorResponses(400, 401, 403, 429)
  async changePassword(
    @Body() body: ChangePasswordDto,
    @CurrentStaff() staff: AuthenticatedStaff,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StaffSessionDto> {
    const session = await this.auth.changePassword(staff, body.currentPassword, body.newPassword);
    this.cookies.setStaffSession(res, session, true);
    return expiry(session);
  }

  @Post('password/forgot')
  @Public()
  @AuthRateLimit()
  @HttpCode(202)
  @ApiOperation({
    summary: 'Email a password reset link',
    description: 'Always answers 202, whether or not the email belongs to an active account.',
  })
  @ApiErrorResponses(400, 429)
  async forgotPassword(@Body() body: ForgotPasswordDto): Promise<null> {
    await this.auth.requestPasswordReset(body.email);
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
  async resetPassword(@Body() body: SetPasswordWithLinkDto): Promise<void> {
    await this.auth.resetPassword(body.token, body.password);
  }

  @Post('accept-invite')
  @Public()
  @AuthRateLimit()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Accept an invite by choosing a password',
    description: 'Activates the account. Then sign in.',
  })
  @ApiErrorResponses(400, 429)
  async acceptInvite(@Body() body: SetPasswordWithLinkDto): Promise<void> {
    await this.auth.acceptInvite(body.token, body.password);
  }
}

function expiry(session: IssuedSession): StaffSessionDto {
  return { accessExpiresAt: session.accessExpiresAt, sessionExpiresAt: session.sessionExpiresAt };
}
