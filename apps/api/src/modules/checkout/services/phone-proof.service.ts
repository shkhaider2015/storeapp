import { Injectable } from '@nestjs/common';
import { type Locale, OrderLimits } from '@storeapp/shared';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ClsService } from 'nestjs-cls';
import { AppConfig } from '../../../core/config/app-config.service';
import { type RequestContextStore } from '../../../core/context/request-context';
import { OtpPurpose, OtpService } from '../../auth/services/otp.service';
import { type Customer } from '../../customers/entities/customer.entity';

const TOKEN = /^(\d{1,13})\.([0-9a-f]{64})$/;

export interface PhoneProof {
  token: string;
  expiresAt: Date;
}

/**
 * Proves that the phone of an order belongs to the person ordering (docs/11-workflows.md §1
 * step 3). A correct code gives a signed token for that phone; nothing is stored, so it also
 * works for a second order within its half hour.
 */
@Injectable()
export class PhoneProofService {
  private readonly key: Buffer;

  constructor(
    private readonly otp: OtpService,
    private readonly cls: ClsService<RequestContextStore>,
    config: AppConfig,
  ) {
    this.key = createHmac('sha256', config.get('JWT_ACCESS_SECRET')).update('phone').digest();
  }

  async sendCode(phoneE164: string, locale: Locale): Promise<void> {
    const subject = { purpose: OtpPurpose.CHECKOUT, phoneE164 };
    await this.otp.request(subject, { ip: this.cls.get('ip'), locale });
  }

  async verifyCode(phoneE164: string, code: string): Promise<PhoneProof> {
    await this.otp.verify({ purpose: OtpPurpose.CHECKOUT, phoneE164 }, code);
    const expiresAt = new Date(Date.now() + OrderLimits.PHONE_TOKEN_MINUTES * 60_000);
    const expires = String(expiresAt.getTime());
    return { token: `${expires}.${this.sign(phoneE164, expires)}`, expiresAt };
  }

  /** By a token, or because it is the signed-in customer's own number. */
  isProved(phoneE164: string, token: string | null, customer: Customer | null): boolean {
    if (customer?.phoneVerifiedAt && customer.phoneE164 === phoneE164) return true;
    const [, expires, mac] = TOKEN.exec(token ?? '') ?? [];
    if (!expires || Number(expires) <= Date.now()) return false;
    return timingSafeEqual(Buffer.from(mac!), Buffer.from(this.sign(phoneE164, expires)));
  }

  private sign(phoneE164: string, expires: string): string {
    return createHmac('sha256', this.key).update(`${phoneE164}.${expires}`).digest('hex');
  }
}
