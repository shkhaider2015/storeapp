import { Injectable } from '@nestjs/common';
import type { CookieOptions, Response } from 'express';
import { AppConfig } from '../config/app-config.service';
import {
  ACCESS_COOKIE_PATH,
  Audience,
  CSRF_COOKIE,
  CUSTOMER_CSRF_COOKIE,
  CUSTOMER_REFRESH_COOKIE_PATH,
  CustomerCookie,
  randomToken,
  STAFF_REFRESH_COOKIE_PATH,
  StaffCookie,
} from './auth.constants';

export interface SessionCookies {
  accessToken: string;
  refreshToken: string;
  /** End of the session: the cookies last until then. */
  sessionExpiresAt: Date;
}

const COOKIES = {
  [Audience.STAFF]: {
    access: StaffCookie.ACCESS,
    refresh: StaffCookie.REFRESH,
    refreshPath: STAFF_REFRESH_COOKIE_PATH,
    csrf: CSRF_COOKIE,
  },
  [Audience.CUSTOMER]: {
    access: CustomerCookie.ACCESS,
    refresh: CustomerCookie.REFRESH,
    refreshPath: CUSTOMER_REFRESH_COOKIE_PATH,
    csrf: CUSTOMER_CSRF_COOKIE,
  },
} as const;

/**
 * Sets and clears the auth cookies of one audience: httpOnly access and refresh tokens,
 * plus a readable CSRF token, all SameSite=Lax and Secure outside development and test.
 */
@Injectable()
export class AuthCookies {
  private readonly secure: boolean;

  constructor(config: AppConfig) {
    this.secure = config.get('COOKIE_SECURE');
  }

  setSession(res: Response, aud: Audience, session: SessionCookies, rotateCsrf: boolean): void {
    const { access, refresh, refreshPath, csrf } = COOKIES[aud];
    const expires = session.sessionExpiresAt;
    // The access cookie lives as long as the session; the token inside expires sooner
    // and the web app refreshes it.
    res.cookie(access, session.accessToken, this.options(ACCESS_COOKIE_PATH, expires));
    res.cookie(refresh, session.refreshToken, this.options(refreshPath, expires));
    if (rotateCsrf) {
      res.cookie(csrf, randomToken(), { ...this.options('/', expires), httpOnly: false });
    }
  }

  clearSession(res: Response, aud: Audience): void {
    const { access, refresh, refreshPath, csrf } = COOKIES[aud];
    res.clearCookie(access, this.options(ACCESS_COOKIE_PATH));
    res.clearCookie(refresh, this.options(refreshPath));
    res.clearCookie(csrf, { ...this.options('/'), httpOnly: false });
  }

  private options(path: string, expires?: Date): CookieOptions {
    return { httpOnly: true, secure: this.secure, sameSite: 'lax', path, expires };
  }
}
