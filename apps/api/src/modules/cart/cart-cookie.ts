import { Injectable } from '@nestjs/common';
import { CartLimits } from '@storeapp/shared';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfig } from '../../core/config/app-config.service';

export const CART_COOKIE = 'sa_cart';
const MAX_AGE_MS = CartLimits.GUEST_TTL_DAYS * 24 * 60 * 60 * 1000;

/** The guest cart's id in this browser: httpOnly, and SameSite=Lax against other sites. */
@Injectable()
export class CartCookie {
  private readonly options: CookieOptions;

  constructor(config: AppConfig) {
    this.options = {
      httpOnly: true,
      secure: config.get('COOKIE_SECURE'),
      sameSite: 'lax',
      path: '/api',
    };
  }

  read(req: Request): string | undefined {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[CART_COOKIE];
    return typeof value === 'string' ? value : undefined;
  }

  /** Sets it again on every use, so it lives as long as the cart; null takes it away. */
  write(req: Request, res: Response, id: string | null): void {
    if (id) res.cookie(CART_COOKIE, id, { ...this.options, maxAge: MAX_AGE_MS });
    else if (this.read(req) !== undefined) res.clearCookie(CART_COOKIE, this.options);
  }
}
