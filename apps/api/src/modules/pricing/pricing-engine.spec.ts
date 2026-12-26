import { type CouponProblem } from '@storeapp/shared';
import {
  priceOrder,
  type PricingCoupon,
  type PricingInput,
  type PricingLine,
  type PricingResult,
} from './pricing-engine';

const NOW = new Date('2026-12-26T12:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);
/** Rupees as paisa. */
const rs = (rupees: number) => rupees * 100;

function line(id: string, unitPrice: number, overrides: Partial<PricingLine> = {}): PricingLine {
  return {
    variantId: id,
    productId: `product-${id}`,
    categoryIds: [],
    unitPrice,
    compareAtPrice: null,
    quantity: 1,
    ...overrides,
  };
}

const COUPON: PricingCoupon = {
  type: 'PERCENTAGE',
  value: 1000,
  maxDiscount: null,
  minOrderValue: null,
  startsAt: null,
  endsAt: null,
  usageLimitTotal: null,
  timesUsed: 0,
  usageLimitPerCustomer: null,
  usesByCustomer: 0,
  scope: 'ALL',
  categoryIds: [],
  productIds: [],
  excludeSaleItems: false,
  paymentMethodRestriction: 'ANY',
  isActive: true,
};

function price(input: Partial<PricingInput>, coupon?: Partial<PricingCoupon>): PricingResult {
  return priceOrder({
    lines: [line('a', rs(1000))],
    coupon: coupon ? { ...COUPON, ...coupon } : null,
    shipping: null,
    paymentMethod: null,
    codFee: 0,
    now: NOW,
    ...input,
  });
}

describe('priceOrder', () => {
  describe('without a coupon', () => {
    it('adds up the lines', () => {
      const result = price({
        lines: [line('a', rs(1000), { quantity: 2 }), line('b', 12_345, { quantity: 3 })],
      });
      expect(result).toEqual({
        lines: [
          { variantId: 'a', subtotal: rs(2000), discount: 0, total: rs(2000) },
          { variantId: 'b', subtotal: 37_035, discount: 0, total: 37_035 },
        ],
        subtotal: 237_035,
        discountTotal: 0,
        shippingFee: null,
        shippingDiscount: 0,
        manualDiscount: 0,
        codFee: 0,
        taxTotal: 0,
        total: 237_035,
        couponProblem: null,
      });
    });

    it('is nothing for an empty cart', () => {
      expect(price({ lines: [] })).toMatchObject({ lines: [], subtotal: 0, total: 0 });
    });
  });

  describe('coupon types and rounding', () => {
    it.each<[string, Partial<PricingCoupon>, number, number]>([
      ['10 % of Rs 1,000', { value: 1000 }, rs(1000), rs(100)],
      ['12.5 % of Rs 999', { value: 1250 }, rs(999), 12_487], // 12,487.5
      ['a third, rounded down', { value: 3333 }, 100, 33],
      ['less than one paisa', { value: 1 }, 9_999, 0],
      ['100 %', { value: 10_000 }, rs(1000), rs(1000)],
      ['a percentage below its cap', { value: 1000, maxDiscount: rs(200) }, rs(1000), rs(100)],
      ['a percentage at its cap', { value: 2000, maxDiscount: rs(200) }, rs(1000), rs(200)],
      ['a percentage over its cap', { value: 5000, maxDiscount: rs(200) }, rs(1000), rs(200)],
      ['a fixed amount', { type: 'FIXED', value: rs(300) }, rs(1000), rs(300)],
      ['a fixed amount over the price', { type: 'FIXED', value: rs(3000) }, rs(1000), rs(1000)],
      ['free shipping', { type: 'FREE_SHIPPING', value: 0 }, rs(1000), 0],
    ])('takes off %s', (_name, coupon, unitPrice, discount) => {
      const result = price({ lines: [line('a', unitPrice)] }, coupon);
      expect(result).toMatchObject({
        couponProblem: null,
        discountTotal: discount,
        total: unitPrice - discount,
      });
    });

    it('rounds once for the order, not once for each line', () => {
      // 10 % of 15 paisa is 1.5 each: 3 together, though every line alone would give 1.
      const result = price({ lines: [line('a', 15), line('b', 15)] }, { value: 1000 });
      expect(result.discountTotal).toBe(3);
      expect(result.lines.map((l) => l.discount)).toEqual([2, 1]);
    });
  });

  describe('sharing the discount over the lines', () => {
    it.each<[string, Partial<PricingCoupon>, number[], number[]]>([
      ['in proportion', { type: 'FIXED', value: 100 }, [300, 700], [30, 70]],
      ['by largest remainder', { type: 'FIXED', value: 100 }, [100, 200], [33, 67]],
      [
        'equal lines, first one first',
        { type: 'FIXED', value: 100 },
        [500, 500, 500],
        [34, 33, 33],
      ],
      ['up to the whole price', { type: 'FIXED', value: 9_999 }, [10, 20], [10, 20]],
    ])('%s', (_name, coupon, prices, shares) => {
      const result = price({ lines: prices.map((p, i) => line(`l${i}`, p)) }, coupon);
      expect(result.lines.map((l) => l.discount)).toEqual(shares);
      expect(result.lines.reduce((sum, l) => sum + l.discount, 0)).toBe(result.discountTotal);
      expect(result.lines.reduce((sum, l) => sum + l.total, 0)).toBe(result.total);
    });
  });

  describe('a discount by staff', () => {
    it.each<[string, Partial<PricingCoupon> | undefined, number[], number, number[], number]>([
      ['alone, by largest remainder', undefined, [100, 200], 100, [33, 67], 100],
      // 10 % off 300 = 30, then 100 more over what is left (90 and 180).
      ['after the coupon', {}, [100, 200], 100, [10 + 33, 20 + 67], 130],
      ['never more than the items cost', undefined, [100, 200], 9_999, [100, 200], 300],
      ['nothing', undefined, [100, 200], 0, [0, 0], 0],
    ])('%s', (_name, coupon, prices, manualDiscount, shares, discountTotal) => {
      const result = price(
        { lines: prices.map((p, i) => line(`l${i}`, p)), manualDiscount },
        coupon,
      );
      expect(result.lines.map((l) => l.discount)).toEqual(shares);
      expect(result.discountTotal).toBe(discountTotal);
      expect(result.manualDiscount).toBe(discountTotal - (coupon ? 30 : 0));
      expect(result.lines.reduce((sum, l) => sum + l.total, 0)).toBe(result.total);
    });

    it('counts towards the free-shipping threshold, like a coupon', () => {
      const result = price({
        lines: [line('a', rs(1000))],
        manualDiscount: rs(100),
        shipping: { fee: rs(250), freeThreshold: rs(1000) },
      });
      expect(result).toMatchObject({ shippingFee: rs(250), total: rs(1150) });
    });
  });

  describe('what a coupon covers', () => {
    const shirt = line('shirt', rs(1000), { categoryIds: ['clothing', 'shirts'] });
    const perfume = line('perfume', rs(500), {
      categoryIds: ['perfume'],
      compareAtPrice: rs(800),
    });

    it.each<[string, Partial<PricingCoupon>, [number, number]]>([
      ['everything', {}, [100, 50]],
      ['a category', { scope: 'CATEGORIES', categoryIds: ['perfume'] }, [0, 50]],
      [
        'a category above the product’s',
        { scope: 'CATEGORIES', categoryIds: ['clothing'] },
        [100, 0],
      ],
      [
        'any of several categories',
        { scope: 'CATEGORIES', categoryIds: ['perfume', 'shirts'] },
        [100, 50],
      ],
      ['a product', { scope: 'PRODUCTS', productIds: ['product-shirt'] }, [100, 0]],
      ['what is not on sale', { excludeSaleItems: true }, [100, 0]],
    ])('%s', (_name, coupon, [onShirt, onPerfume]) => {
      const result = price({ lines: [shirt, perfume] }, coupon);
      expect(result.couponProblem).toBeNull();
      expect(result.lines.map((l) => l.discount)).toEqual([rs(onShirt), rs(onPerfume)]);
    });

    it('a fixed amount is at most the price of the covered items', () => {
      const coupon = {
        type: 'FIXED',
        value: rs(700),
        scope: 'CATEGORIES',
        categoryIds: ['perfume'],
      };
      const result = price({ lines: [shirt, perfume] }, coupon as Partial<PricingCoupon>);
      expect(result.lines.map((l) => l.discount)).toEqual([0, rs(500)]);
    });

    it.each<[string, Partial<PricingCoupon>]>([
      ['no item in the category', { scope: 'CATEGORIES', categoryIds: ['shoes'] }],
      ['another product', { scope: 'PRODUCTS', productIds: ['product-hat'] }],
      [
        'only sale items in scope',
        { scope: 'CATEGORIES', categoryIds: ['perfume'], excludeSaleItems: true },
      ],
    ])('does not apply with %s', (_name, coupon) => {
      expect(price({ lines: [shirt, perfume] }, coupon)).toMatchObject({
        couponProblem: 'COUPON_NOT_APPLICABLE',
        discountTotal: 0,
        total: rs(1500),
      });
    });

    it('does not apply to an empty cart', () => {
      expect(price({ lines: [] }, {}).couponProblem).toBe('COUPON_NOT_APPLICABLE');
    });
  });

  describe('when a coupon works', () => {
    it.each<[string, Partial<PricingCoupon>, Partial<PricingInput>, CouponProblem | null]>([
      ['disabled', { isActive: false }, {}, 'COUPON_NOT_FOUND'],
      ['starting now', { startsAt: NOW }, {}, null],
      ['starting in a moment', { startsAt: later(1) }, {}, 'COUPON_NOT_STARTED'],
      ['ending in a moment', { endsAt: later(1) }, {}, null],
      ['ending now', { endsAt: NOW }, {}, 'COUPON_EXPIRED'],
      ['with uses left', { usageLimitTotal: 5, timesUsed: 4 }, {}, null],
      ['used up', { usageLimitTotal: 5, timesUsed: 5 }, {}, 'COUPON_USED_UP'],
      [
        'with a use left for the customer',
        { usageLimitPerCustomer: 2, usesByCustomer: 1 },
        {},
        null,
      ],
      [
        'used by the customer',
        { usageLimitPerCustomer: 1, usesByCustomer: 1 },
        {},
        'COUPON_ALREADY_USED',
      ],
      ['at the minimum order', { minOrderValue: rs(1000) }, {}, null],
      ['one paisa below the minimum', { minOrderValue: rs(1000) + 1 }, {}, 'COUPON_MIN_ORDER'],
      [
        'for ONLINE, paid ONLINE',
        { paymentMethodRestriction: 'ONLINE' },
        { paymentMethod: 'ONLINE' },
        null,
      ],
      [
        'for ONLINE, paid COD',
        { paymentMethodRestriction: 'ONLINE' },
        { paymentMethod: 'COD' },
        'COUPON_PAYMENT_METHOD',
      ],
      ['for COD, paid COD', { paymentMethodRestriction: 'COD' }, { paymentMethod: 'COD' }, null],
      [
        'for COD, paid ONLINE',
        { paymentMethodRestriction: 'COD' },
        { paymentMethod: 'ONLINE' },
        'COUPON_PAYMENT_METHOD',
      ],
      ['for COD, method not chosen yet', { paymentMethodRestriction: 'COD' }, {}, null],
      // The most lasting reason is the one shown.
      [
        'expired and below the minimum',
        { endsAt: NOW, minOrderValue: rs(9000) },
        {},
        'COUPON_EXPIRED',
      ],
    ])('%s', (_name, coupon, input, problem) => {
      const result = price(input, coupon);
      expect(result.couponProblem).toBe(problem);
      expect(result.discountTotal).toBe(problem ? 0 : rs(100));
    });

    it('measures the minimum on the whole cart, not on what the coupon covers', () => {
      const result = price(
        { lines: [line('a', rs(400)), line('b', rs(600))] },
        { minOrderValue: rs(1000), scope: 'PRODUCTS', productIds: ['product-a'] },
      );
      expect(result).toMatchObject({ couponProblem: null, discountTotal: rs(40) });
    });
  });

  describe('delivery and COD fees', () => {
    const fee = rs(250);
    const freeShipping = { type: 'FREE_SHIPPING', value: 0 } as const;

    it.each<
      [
        string,
        Partial<PricingInput>,
        Partial<PricingCoupon> | undefined,
        [number | null, number, number],
      ]
    >([
      ['no city yet', {}, undefined, [null, 0, rs(1000)]],
      ['the fee', { shipping: { fee, freeThreshold: null } }, undefined, [fee, 0, rs(1250)]],
      [
        'below the threshold',
        { shipping: { fee, freeThreshold: rs(1000) + 1 } },
        undefined,
        [fee, 0, rs(1250)],
      ],
      [
        'at the threshold',
        { shipping: { fee, freeThreshold: rs(1000) } },
        undefined,
        [0, 0, rs(1000)],
      ],
      // 1,000 − 10 % = 900.
      [
        'a discount brings it below the threshold',
        { shipping: { fee, freeThreshold: rs(1000) } },
        {},
        [fee, 0, rs(1150)],
      ],
      [
        'at the threshold after the discount',
        { shipping: { fee, freeThreshold: rs(900) } },
        {},
        [0, 0, rs(900)],
      ],
      [
        'a free shipping coupon',
        { shipping: { fee, freeThreshold: null } },
        freeShipping,
        [0, fee, rs(1000)],
      ],
      [
        'a free shipping coupon on free delivery',
        { shipping: { fee, freeThreshold: 0 } },
        freeShipping,
        [0, 0, rs(1000)],
      ],
      ['a free shipping coupon before the city is known', {}, freeShipping, [null, 0, rs(1000)]],
      [
        'a free shipping coupon that does not apply',
        { shipping: { fee, freeThreshold: null } },
        { ...freeShipping, minOrderValue: rs(5000) },
        [fee, 0, rs(1250)],
      ],
    ])('%s', (_name, input, coupon, [shippingFee, shippingDiscount, total]) => {
      expect(price(input, coupon)).toMatchObject({ shippingFee, shippingDiscount, total });
    });

    it.each([
      ['COD', rs(50)],
      ['ONLINE', 0],
      [null, 0],
    ] as const)('the COD fee for %s', (paymentMethod, codFee) => {
      const result = price({
        paymentMethod,
        codFee: rs(50),
        shipping: { fee, freeThreshold: null },
      });
      expect(result).toMatchObject({ codFee, total: rs(1250) + codFee });
    });
  });
});
