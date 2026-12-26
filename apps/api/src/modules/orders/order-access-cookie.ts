import { Injectable } from '@nestjs/common';
import { OrderLimits } from '@storeapp/shared';
import type { CookieOptions, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { AppConfig } from '../../core/config/app-config.service';

export const ORDERS_COOKIE = 'sa_orders';
const TTL_MS = OrderLimits.ACCESS_COOKIE_DAYS * 24 * 60 * 60 * 1000;
const SEPARATOR = '~';
const ENTRY =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(\d{1,13})\.([0-9a-f]{64})$/;

/**
 * Lets the browser that placed an order open it without an account (assumption A23): a signed
 * list of order ids, each with its own end. httpOnly, and SameSite=Lax so that it is there
 * when the payment gateway sends the customer back.
 */
@Injectable()
export class OrderAccessCookie {
  private readonly key: Buffer;
  private readonly options: CookieOptions;

  constructor(config: AppConfig) {
    this.key = createHmac('sha256', config.get('JWT_ACCESS_SECRET')).update('orders').digest();
    this.options = {
      httpOnly: true,
      secure: config.get('COOKIE_SECURE'),
      sameSite: 'lax',
      path: '/api',
      maxAge: TTL_MS,
    };
  }

  /** Ids of the orders this browser may open. */
  read(req: Request, now = Date.now()): string[] {
    return this.entries(req, now).map(({ id }) => id);
  }

  grant(req: Request, res: Response, orderId: string, now = Date.now()): void {
    const kept = this.entries(req, now)
      .filter(({ id }) => id !== orderId)
      .slice(0, OrderLimits.ACCESS_COOKIE_ORDERS_MAX - 1);
    const payload = `${orderId}.${now + TTL_MS}`;
    const entries = [`${payload}.${this.sign(payload)}`, ...kept.map(({ text }) => text)];
    res.cookie(ORDERS_COOKIE, entries.join(SEPARATOR), this.options);
  }

  private entries(req: Request, now: number): { id: string; text: string }[] {
    const value = (req.cookies as Record<string, unknown> | undefined)?.[ORDERS_COOKIE];
    if (typeof value !== 'string') return [];
    return value.split(SEPARATOR, OrderLimits.ACCESS_COOKIE_ORDERS_MAX).flatMap((text) => {
      const [, id, expires, mac] = ENTRY.exec(text) ?? [];
      if (!id || Number(expires) <= now) return [];
      const expected = this.sign(`${id}.${expires}`);
      return timingSafeEqual(Buffer.from(mac!), Buffer.from(expected)) ? { id, text } : [];
    });
  }

  private sign(payload: string): string {
    return createHmac('sha256', this.key).update(payload).digest('hex');
  }
}
