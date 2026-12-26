import { Inject, Injectable } from '@nestjs/common';
import { CartLimits, Patterns } from '@storeapp/shared';
import type Redis from 'ioredis';
import { randomToken } from '../../../core/auth/auth.constants';
import { REDIS } from '../../../core/redis/redis.module';
import { type CartLine } from './cart-merge';
import { type CartContent, type CartStore, type ChangeQuantity } from './cart-store';

const TTL_SECONDS = CartLimits.GUEST_TTL_DAYS * 24 * 60 * 60;

const itemsKey = (id: string) => `cart:g:{${id}}`;
const metaKey = (id: string) => `cart:g:{${id}}:meta`;

/** Field of the items hash: `position:quantity`, because hashes have no order. */
const encode = (position: number, quantity: number) => `${position}:${quantity}`;

/**
 * Writes the items only if nobody changed them since they were read (their `rev`).
 * KEYS: items, meta. ARGV: rev read, ttl, now, then variantId and value pairs.
 */
const REPLACE_IF_UNCHANGED = `
if (redis.call('HGET', KEYS[2], 'rev') or '0') ~= ARGV[1] then return 0 end
redis.call('DEL', KEYS[1])
for i = 4, #ARGV, 2 do redis.call('HSET', KEYS[1], ARGV[i], ARGV[i + 1]) end
redis.call('HINCRBY', KEYS[2], 'rev', 1)
redis.call('HSET', KEYS[2], 'updatedAt', ARGV[3])
redis.call('EXPIRE', KEYS[1], ARGV[2])
redis.call('EXPIRE', KEYS[2], ARGV[2])
return 1`;

/** Reads and deletes in one step, so two requests cannot both merge the cart. */
const TAKE = `
local items = redis.call('HGETALL', KEYS[1])
local coupon = redis.call('HGET', KEYS[2], 'coupon')
redis.call('DEL', KEYS[1], KEYS[2])
return {items, coupon}`;

const ATTEMPTS = 10;

/** Carts of guests, in Redis under the id in their cookie. They expire when not used. */
@Injectable()
export class GuestCartsStore implements CartStore<string> {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  newId(): string {
    return randomToken();
  }

  isId(id: string | undefined): id is string {
    return id !== undefined && Patterns.LINK_TOKEN.test(id);
  }

  async read(id: string): Promise<CartContent> {
    const [items, meta] = await Promise.all([
      this.redis.hgetall(itemsKey(id)),
      this.redis.hgetall(metaKey(id)),
    ]);
    if (Object.keys(meta).length) await this.touch(id);
    return { lines: decode(items), couponCode: meta.coupon ?? null };
  }

  async changeQuantity(id: string, variantId: string, change: ChangeQuantity): Promise<void> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      // Before the items: a change in between makes this one try again.
      const rev = (await this.redis.hget(metaKey(id), 'rev')) ?? '0';
      const lines = decode(await this.redis.hgetall(itemsKey(id)));
      const line = lines.find((l) => l.variantId === variantId);
      const quantity = change(line?.quantity ?? 0, lines.length);
      const next = line
        ? lines.flatMap((l) => (l !== line ? l : quantity ? { variantId, quantity } : []))
        : quantity
          ? [...lines, { variantId, quantity }]
          : lines;
      const saved = await this.redis.eval(
        REPLACE_IF_UNCHANGED,
        2,
        itemsKey(id),
        metaKey(id),
        rev,
        TTL_SECONDS,
        new Date().toISOString(),
        ...next.flatMap((l, position) => [l.variantId, encode(position, l.quantity)]),
      );
      if (saved === 1) return;
    }
    throw new Error('Guest cart changed too often to update');
  }

  async setCoupon(id: string, code: string | null): Promise<void> {
    if (code) await this.redis.hset(metaKey(id), 'coupon', code);
    else await this.redis.hdel(metaKey(id), 'coupon');
    await this.touch(id);
  }

  /** The cart, which is then gone. */
  async take(id: string): Promise<CartContent> {
    const [items, coupon] = (await this.redis.eval(TAKE, 2, itemsKey(id), metaKey(id))) as [
      string[],
      string | null,
    ];
    const pairs = Array.from({ length: items.length / 2 }, (_, i) => [
      items[2 * i]!,
      items[2 * i + 1]!,
    ]);
    return { lines: decode(Object.fromEntries(pairs)), couponCode: coupon };
  }

  async clear(id: string): Promise<void> {
    await this.take(id);
  }

  /** Puts a taken cart back when merging it failed. */
  async restore(id: string, { lines, couponCode }: CartContent): Promise<void> {
    for (const { variantId, quantity } of lines) {
      await this.changeQuantity(id, variantId, () => quantity);
    }
    if (couponCode) await this.setCoupon(id, couponCode);
  }

  private async touch(id: string): Promise<void> {
    await this.redis
      .pipeline()
      .expire(itemsKey(id), TTL_SECONDS)
      .expire(metaKey(id), TTL_SECONDS)
      .exec();
  }
}

function decode(items: Record<string, string>): CartLine[] {
  return Object.entries(items)
    .map(([variantId, value]) => {
      const [position, quantity] = value.split(':').map(Number);
      return { variantId, position: position!, quantity: quantity! };
    })
    .sort((a, b) => a.position - b.position)
    .map(({ variantId, quantity }) => ({ variantId, quantity }));
}
