import { Injectable } from '@nestjs/common';
import {
  CartLineProblem,
  type CouponProblem,
  ErrorCode,
  type PaymentMethod,
} from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import {
  type VariantOffer,
  VariantOffersService,
} from '../catalog/services/variant-offers.service';
import { type Coupon } from '../coupons/entities/coupon.entity';
import { CouponsService } from '../coupons/services/coupons.service';
import { SettingsService } from '../settings/settings.service';
import { ShippingFeesService } from '../shipping/services/shipping-fees.service';
import { priceOrder, type PricingCoupon, type PricingResult } from './pricing-engine';

export interface QuoteRequest {
  lines: readonly { variantId: string; quantity: number }[];
  couponCode: string | null;
  customerId: string | null;
  /** Of the order, once it is known. */
  phoneE164?: string | null;
  cityId?: string | null;
  paymentMethod?: PaymentMethod | null;
}

export interface QuotedLine {
  variantId: string;
  quantity: number;
  /** Null when the variant is gone from the database. */
  offer: VariantOffer | null;
  problem: CartLineProblem | null;
  subtotal: number;
  discount: number;
  total: number;
}

export interface Quote extends Omit<PricingResult, 'lines' | 'couponProblem'> {
  lines: QuotedLine[];
  /** `coupon` is null when no coupon has the code. */
  coupon: { code: string; coupon: Coupon | null; problem: CouponProblem | null } | null;
}

/**
 * Prices a cart or an order from the database (CLAUDE.md rule 8): live prices, stock,
 * coupon, delivery and COD fees. Lines that cannot be bought cost nothing.
 */
@Injectable()
export class PricingService {
  constructor(
    private readonly offers: VariantOffersService,
    private readonly coupons: CouponsService,
    private readonly shipping: ShippingFeesService,
    private readonly settings: SettingsService,
  ) {}

  /** `manager`: read inside this transaction, after locking what must not change. */
  async quote(request: QuoteRequest, manager?: EntityManager): Promise<Quote> {
    const { lines, couponCode, customerId, phoneE164 = null, cityId, paymentMethod } = request;
    const settings = await this.settings.get();
    // One after the other: a transaction has one connection.
    const offers = await this.offers.find(
      lines.map((l) => l.variantId),
      manager,
    );
    const coupon = couponCode
      ? await this.findCoupon(couponCode, { customerId, phoneE164 }, manager)
      : null;
    const rate = cityId ? await this.shipping.rateFor(cityId, manager) : null;
    const checked = lines.map(({ variantId, quantity }) => {
      const offer = offers.get(variantId) ?? null;
      return { variantId, quantity, offer, problem: lineProblem(offer, quantity) };
    });
    const {
      lines: priced,
      couponProblem,
      ...totals
    } = priceOrder({
      lines: checked.flatMap(({ offer, quantity, problem }) =>
        offer && (problem === null || problem === CartLineProblem.NOT_ENOUGH_STOCK)
          ? { ...offer, unitPrice: offer.price, quantity }
          : [],
      ),
      coupon: coupon?.rules ?? null,
      shipping: rate,
      paymentMethod: paymentMethod ?? null,
      codFee: settings.codFee,
      now: new Date(),
    });
    const amounts = new Map(priced.map((line) => [line.variantId, line]));
    return {
      ...totals,
      lines: checked.map((line) => ({
        subtotal: 0,
        discount: 0,
        total: 0,
        ...amounts.get(line.variantId),
        ...line,
      })),
      coupon: couponCode
        ? {
            code: coupon?.entity.code ?? couponCode,
            coupon: coupon?.entity ?? null,
            problem: coupon ? couponProblem : ErrorCode.COUPON_NOT_FOUND,
          }
        : null,
    };
  }

  private async findCoupon(
    code: string,
    customer: { customerId: string | null; phoneE164: string | null },
    manager?: EntityManager,
  ): Promise<{ entity: Coupon; rules: PricingCoupon } | null> {
    const found = await this.coupons.findByCode(code, manager);
    if (!found) return null;
    const { coupon, categoryIds, productIds } = found;
    const usesByCustomer =
      coupon.usageLimitPerCustomer === null
        ? 0
        : await this.coupons.usesBy(coupon.id, customer, manager);
    return { entity: coupon, rules: { ...coupon, categoryIds, productIds, usesByCustomer } };
  }
}

export function lineProblem(offer: VariantOffer | null, quantity: number): CartLineProblem | null {
  if (!offer?.forSale) return CartLineProblem.UNAVAILABLE;
  if (offer.stock <= 0) return CartLineProblem.OUT_OF_STOCK;
  return offer.stock < quantity ? CartLineProblem.NOT_ENOUGH_STOCK : null;
}
