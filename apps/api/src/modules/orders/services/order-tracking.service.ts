import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { businessToday, ErrorCode, OrderLimits, Patterns } from '@storeapp/shared';
import type Redis from 'ioredis';
import { DomainError } from '../../../core/http/domain-error';
import { REDIS } from '../../../core/redis/redis.module';
import { OrderQueryService, type TrackedOrder } from './order-query.service';

const DAY_SECONDS = 24 * 3600;

/** The public tracking page, and finding it by order number and phone. */
@Injectable()
export class OrderTrackingService {
  constructor(
    private readonly orders: OrderQueryService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async track(token: string): Promise<TrackedOrder> {
    if (!Patterns.LINK_TOKEN.test(token)) throw DomainError.notFound('Order not found');
    return this.orders.findByToken(token);
  }

  /**
   * The order's tracking token. Order numbers can be guessed, so the phone must match, a
   * wrong one looks like a wrong number, and each order number takes a few wrong tries a day.
   */
  async lookup(orderNumber: string, phoneE164: string): Promise<string> {
    const key = `track:misses:${orderNumber}:${businessToday()}`;
    const misses = Number(await this.redis.get(key));
    if (misses >= OrderLimits.LOOKUPS_PER_ORDER_PER_DAY) {
      throw new DomainError(
        ErrorCode.RATE_LIMITED,
        'Too many tries for this order. Try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const order = await this.orders.findByNumber(orderNumber);
    if (order && [order.contactPhoneE164, order.shipPhoneE164].includes(phoneE164)) {
      return order.trackingToken;
    }
    await this.redis.multi().incr(key).expire(key, DAY_SECONDS).exec();
    throw DomainError.notFound('We found no order with this number and phone');
  }
}
