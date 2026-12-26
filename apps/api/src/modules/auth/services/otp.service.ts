import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ErrorCode, type Locale, MessageChannel, MessageEvent, OtpRules } from '@storeapp/shared';
import type Redis from 'ioredis';
import { createHmac, randomInt } from 'node:crypto';
import { AppConfig } from '../../../core/config/app-config.service';
import { DomainError } from '../../../core/http/domain-error';
import { REDIS } from '../../../core/redis/redis.module';
import { MessagingService } from '../../messaging/services/messaging.service';
import { ContactLimiter } from './contact-limiter.service';

/** What a code is good for: one sent for signing in cannot reset a password. */
export const OtpPurpose = {
  LOGIN: 'login',
  PASSWORD_RESET: 'password-reset',
  PHONE_CHANGE: 'phone-change',
  CHECKOUT: 'checkout',
} as const;
export type OtpPurpose = (typeof OtpPurpose)[keyof typeof OtpPurpose];

export interface OtpSubject {
  purpose: OtpPurpose;
  phoneE164: string;
  /** PHONE_CHANGE: the account the number is for. */
  customerId?: string;
}

const TTL_SECONDS = OtpRules.TTL_MINUTES * 60;

/** KEYS[1] = code record. ARGV: mac, max attempts. */
const VERIFY = `
local r = redis.call('HMGET', KEYS[1], 'mac', 'attempts', 'messageId')
if not r[1] then return {'invalid'} end
if tonumber(r[2]) >= tonumber(ARGV[2]) then return {'exceeded'} end
if r[1] == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return {'ok', r[3] or ''}
end
if redis.call('HINCRBY', KEYS[1], 'attempts', 1) >= tonumber(ARGV[2]) then return {'exceeded'} end
return {'invalid'}`;

/**
 * One-time codes by SMS, with WhatsApp as the fallback (docs/11-workflows.md §3). Redis keeps
 * a keyed hash of the code, never the code. A new code replaces the last one, a correct one
 * works once, and five wrong ones end it.
 */
@Injectable()
export class OtpService {
  private readonly key: Buffer;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly messaging: MessagingService,
    private readonly limiter: ContactLimiter,
    config: AppConfig,
  ) {
    this.key = createHmac('sha256', config.get('JWT_ACCESS_SECRET')).update('otp').digest();
  }

  /**
   * Sends a code. With `send: false` everything looks the same to the caller but no message
   * goes out: for a password reset of a number without an account.
   */
  async request(
    subject: OtpSubject,
    options: { ip?: string; locale: Locale; send?: boolean },
  ): Promise<void> {
    this.messaging.assertSmsConfigured();
    await this.limiter.assertMaySend(subject.phoneE164, options.ip);

    const key = recordKey(subject);
    const previous = await this.redis.hget(key, 'messageId');
    if (previous) await this.messaging.cancelFallback(previous);

    const code = String(randomInt(10 ** OtpRules.LENGTH)).padStart(OtpRules.LENGTH, '0');
    await this.redis
      .multi()
      .del(key)
      .hset(key, { mac: this.mac(key, code), attempts: '0' })
      .expire(key, TTL_SECONDS)
      .exec();
    if (options.send === false) return;

    const messageId = await this.messaging.send({
      event: MessageEvent.OTP,
      channel: MessageChannel.SMS,
      to: subject.phoneE164,
      locale: options.locale,
      values: { code, minutes: String(OtpRules.TTL_MINUTES) },
      customerId: subject.customerId,
    });
    // The code may have been used already; don't bring its record back.
    await this.redis.eval(
      `if redis.call('EXISTS', KEYS[1]) == 1 then redis.call('HSET', KEYS[1], 'messageId', ARGV[1]) end`,
      1,
      key,
      messageId,
    );
  }

  /** Uses up the code, or throws OTP_INVALID / OTP_ATTEMPTS_EXCEEDED. */
  async verify(subject: OtpSubject, code: string): Promise<void> {
    const key = recordKey(subject);
    const [status, messageId] = (await this.redis.eval(
      VERIFY,
      1,
      key,
      this.mac(key, code),
      OtpRules.MAX_ATTEMPTS,
    )) as [string, string?];
    if (status === 'ok') {
      if (messageId) await this.messaging.cancelFallback(messageId);
      return;
    }
    throw status === 'exceeded'
      ? new DomainError(
          ErrorCode.OTP_ATTEMPTS_EXCEEDED,
          'Too many wrong codes. Ask for a new one.',
          HttpStatus.BAD_REQUEST,
          [{ field: 'code', message: 'Too many wrong codes' }],
        )
      : new DomainError(
          ErrorCode.OTP_INVALID,
          'The code is not correct or has expired',
          HttpStatus.BAD_REQUEST,
          [{ field: 'code', message: 'Not correct or expired' }],
        );
  }

  private mac(key: string, code: string): string {
    return createHmac('sha256', this.key).update(`${key}:${code}`).digest('hex');
  }
}

function recordKey({ purpose, phoneE164, customerId }: OtpSubject): string {
  return `otp:${purpose}:${customerId ?? ''}:${phoneE164}`;
}
