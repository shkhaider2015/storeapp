import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, OtpRules } from '@storeapp/shared';
import type Redis from 'ioredis';
import { DomainError } from '../../../core/http/domain-error';
import { REDIS } from '../../../core/redis/redis.module';

const HOUR = 3600;

/**
 * KEYS: wait, contact count, ip count. ARGV: resend seconds, max per contact, max per ip,
 * window. Returns 0 and counts the request, or how many seconds to wait. A refused request
 * counts for nothing.
 */
const TAKE = `
local wait = redis.call('TTL', KEYS[1])
if wait > 0 then return wait end
for i = 2, 3 do
  if tonumber(redis.call('GET', KEYS[i]) or '0') >= tonumber(ARGV[i]) then
    return math.max(redis.call('TTL', KEYS[i]), 1)
  end
end
redis.call('SET', KEYS[1], '1', 'EX', ARGV[1])
for i = 2, 3 do
  if redis.call('INCR', KEYS[i]) == 1 then redis.call('EXPIRE', KEYS[i], ARGV[4]) end
end
return 0`;

/**
 * How often strangers can make us write to one phone or email address
 * (docs/11-workflows.md §3): one message a minute and five an hour, twenty an hour per IP.
 * Applied before looking for an account, so a refusal says nothing about one.
 */
@Injectable()
export class ContactLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Seconds to wait; 0 when the message may go. */
  async take(contact: string, ip: string | undefined): Promise<number> {
    const kind = contact.includes('@') ? 'email' : 'phone';
    return (await this.redis.eval(
      TAKE,
      3,
      `contact:wait:${kind}:${contact}`,
      `contact:count:${kind}:${contact}`,
      `contact:ip:${kind}:${ip ?? 'unknown'}`,
      OtpRules.RESEND_SECONDS,
      OtpRules.MAX_PER_PHONE_PER_HOUR,
      OtpRules.MAX_PER_IP_PER_HOUR,
      HOUR,
    )) as number;
  }

  /** `take`, or 429 with the seconds to wait in `details`. */
  async assertMaySend(contact: string, ip: string | undefined): Promise<void> {
    const seconds = await this.take(contact, ip);
    if (!seconds) return;
    throw new DomainError(
      ErrorCode.OTP_RATE_LIMITED,
      `Wait ${seconds} seconds before asking again`,
      HttpStatus.TOO_MANY_REQUESTS,
      [{ field: 'retryAfterSeconds', message: String(seconds) }],
    );
  }
}
