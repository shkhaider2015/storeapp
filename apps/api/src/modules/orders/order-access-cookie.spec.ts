import { OrderLimits } from '@storeapp/shared';
import type { Request, Response } from 'express';
import { type AppConfig } from '../../core/config/app-config.service';
import { uuidv7 } from '../../core/database/uuid';
import { OrderAccessCookie, ORDERS_COOKIE } from './order-access-cookie';

const DAY = 24 * 3600 * 1000;

describe('OrderAccessCookie', () => {
  const create = (secret = 'a-secret') =>
    new OrderAccessCookie({
      get: (key: string) => (key === 'JWT_ACCESS_SECRET' ? secret : true),
    } as unknown as AppConfig);
  const cookie = create();
  const withCookie = (value?: string) =>
    ({ cookies: { [ORDERS_COOKIE]: value } }) as unknown as Request;
  /** What the browser holds after `ids` were granted one after the other. */
  const granted = (ids: string[], now?: number) =>
    ids.reduce<string | undefined>((value, id) => {
      let next = '';
      const res = { cookie: (_name: string, text: string) => (next = text) } as unknown as Response;
      cookie.grant(withCookie(value), res, id, now);
      return next;
    }, undefined);

  it('opens the orders it was given for, the newest first', () => {
    const ids = [uuidv7(), uuidv7(), uuidv7()];
    expect(cookie.read(withCookie(granted(ids)))).toEqual([...ids].reverse());
  });

  it('names an order once, and lets the oldest go', () => {
    const ids = Array.from({ length: OrderLimits.ACCESS_COOKIE_ORDERS_MAX + 2 }, () => uuidv7());
    const held = cookie.read(withCookie(granted([...ids, ids.at(-1)!])));
    expect(held).toEqual(ids.slice(2).reverse());
  });

  it('ends each order on its own', () => {
    const now = Date.now();
    const [old, fresh] = [uuidv7(), uuidv7()];
    const first = granted([old], now - (OrderLimits.ACCESS_COOKIE_DAYS - 1) * DAY)!;
    let value = '';
    const res = { cookie: (_name: string, text: string) => (value = text) } as unknown as Response;
    cookie.grant(withCookie(first), res, fresh, now);
    expect(cookie.read(withCookie(value), now)).toEqual([fresh, old]);
    expect(cookie.read(withCookie(value), now + 2 * DAY)).toEqual([fresh]);
  });

  it('refuses what it did not sign', () => {
    const value = granted([uuidv7()])!;
    expect(create('another-secret').read(withCookie(value))).toEqual([]);
    expect(cookie.read(withCookie(value.replace(/^.{36}/, uuidv7())))).toEqual([]);
    for (const text of [undefined, '', '~~', 'a.b.c', value.slice(0, -1)]) {
      expect(cookie.read(withCookie(text))).toEqual([]);
    }
  });
});
