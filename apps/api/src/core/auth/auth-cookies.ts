import { Injectable } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { AppConfig } from '../config/app-config.service';
import {
  ACCESS_COOKIE_PATH,
  CSRF_COOKIE,
  randomToken,
  STAFF_REFRESH_COOKIE_PATH,
  StaffCookie,
} from './auth.constants';

export interface StaffSessionCookies {
  accessToken: string;
  refreshToken: string;
  /** End of the session: the refresh and CSRF cookies last until then. */
  sessionExpiresAt: Date;
}

/**
 * Sets and clears the staff auth cookies: httpOnly access and refresh tokens, plus a
 * readable CSRF token, all SameSite=Lax and Secure outside development and test.
 */
@Injectable()
export class AuthCookies {
  private readonly secure: boolean;

  constructor(config: AppConfig) {
    this.secure = config.get('COOKIE_SECURE');
  }

  setStaffSession(res: Response, cookies: StaffSessionCookies, rotateCsrf: boolean): void {
    const expires = cookies.sessionExpiresAt;
    // The access cookie lives as long as the session; the token inside expires sooner
    // and the web app refreshes it.
    res.cookie(StaffCookie.ACCESS, cookies.accessToken, this.options(ACCESS_COOKIE_PATH, expires));
    res.cookie(
      StaffCookie.REFRESH,
      cookies.refreshToken,
      this.options(STAFF_REFRESH_COOKIE_PATH, expires),
    );
    if (rotateCsrf) {
      res.cookie(CSRF_COOKIE, randomToken(), { ...this.options('/', expires), httpOnly: false });
    }
  }

  clearStaffSession(res: Response): void {
    res.clearCookie(StaffCookie.ACCESS, this.options(ACCESS_COOKIE_PATH));
    res.clearCookie(StaffCookie.REFRESH, this.options(STAFF_REFRESH_COOKIE_PATH));
    res.clearCookie(CSRF_COOKIE, { ...this.options('/'), httpOnly: false });
  }

  private options(path: string, expires?: Date): CookieOptions {
    return { httpOnly: true, secure: this.secure, sameSite: 'lax', path, expires };
  }
}
