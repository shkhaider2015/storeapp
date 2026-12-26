import {
  CouponPaymentRestriction,
  CouponScope,
  couponTermsProblems,
  CouponType,
} from '@storeapp/shared';
import { couponBody, couponFormValues } from '@/features/coupons/coupon-form';
import { type Coupon } from '@/features/coupons/coupons-api';
import { type CouponFormValues, couponSchema } from './coupon';
import { testT } from './test-translator';

const schema = couponSchema(testT);
const valid: CouponFormValues = {
  ...couponFormValues(null),
  code: ' eid-2027 ',
  value: '12.5',
};

const errorsOf = (change: Partial<CouponFormValues>) => {
  try {
    schema.validateSync({ ...valid, ...change }, { abortEarly: false });
    return {};
  } catch (err) {
    const { inner } = err as { inner: { path: string; message: string }[] };
    return Object.fromEntries(inner.map((e) => [e.path, e.message]));
  }
};
const bodyOf = (change: Partial<CouponFormValues>) =>
  couponBody(schema.cast({ ...valid, ...change }) as CouponFormValues);

describe('couponSchema', () => {
  it('accepts empty optional fields, which Formik hands over as undefined', () => {
    const empty = Object.fromEntries(Object.entries(valid).map(([k, v]) => [k, v || undefined]));
    const values = { ...empty, usageLimitTotal: null, usageLimitPerCustomer: null };
    expect(errorsOf({ ...values, excludeSaleItems: false } as object)).toEqual({});
  });

  it('accepts every kind of coupon', () => {
    expect(errorsOf({})).toEqual({});
    expect(errorsOf({ type: CouponType.FIXED, value: '500' })).toEqual({});
    expect(errorsOf({ type: CouponType.FREE_SHIPPING, value: '' })).toEqual({});
  });

  it.each<[string, Partial<CouponFormValues>, object]>([
    ['a code with spaces', { code: '10 off' }, { code: 'couponCode' }],
    ['no discount', { value: '' }, { value: expect.any(String) as string }],
    ['0 %', { value: '0' }, { value: 'percent' }],
    ['more than 100 %', { value: '100.01' }, { value: 'percent' }],
    ['Rs 0', { type: CouponType.FIXED, value: '0' }, { value: 'aboveZero' }],
    [
      'an end before the start',
      { startsAt: '2027-01-02T00:00', endsAt: '2027-01-01T23:59' },
      { endsAt: 'endAfterStart' },
    ],
    ['no category', { scope: CouponScope.CATEGORIES }, { categoryIds: 'chooseAtLeastOne' }],
    ['no product', { scope: CouponScope.PRODUCTS }, { productIds: 'chooseAtLeastOne' }],
    ['a limit of 0', { usageLimitTotal: 0 }, { usageLimitTotal: expect.any(String) as string }],
  ])('refuses %s', (_what, change, errors) => {
    expect(errorsOf(change)).toEqual(errors);
  });
});

describe('couponBody', () => {
  it('turns what was typed into basis points, paisa and instants', () => {
    expect(
      bodyOf({ maxDiscount: '1000', minOrderValue: '2500.50', startsAt: '2027-03-01T00:00' }),
    ).toMatchObject({
      code: 'EID-2027',
      value: 1250,
      maxDiscount: 100_000,
      minOrderValue: 250_050,
      startsAt: '2027-02-28T19:00:00.000Z',
      endsAt: null,
      description: null,
    });
  });

  it('clears what the type and scope do not use, so the API accepts it', () => {
    const leftovers = { maxDiscount: '50', categoryIds: ['c1'], productIds: ['p1'] };
    for (const type of Object.values(CouponType)) {
      for (const scope of Object.values(CouponScope)) {
        const value = type === CouponType.FREE_SHIPPING ? '' : '10';
        const body = bodyOf({ ...leftovers, type, scope, value });
        expect(
          couponTermsProblems({
            ...body,
            maxDiscount: body.maxDiscount ?? null,
            startsAt: null,
            endsAt: null,
            categoryIds: body.categoryIds ?? [],
            productIds: body.productIds ?? [],
          }),
        ).toEqual([]);
      }
    }
  });

  it('gives back what was loaded', () => {
    const coupon: Coupon = {
      id: 'c',
      version: 3,
      code: 'EID-2027',
      description: 'Eid',
      type: CouponType.PERCENTAGE,
      value: 1250,
      maxDiscount: 100_000,
      minOrderValue: null,
      startsAt: '2027-03-01T05:30:00.000Z',
      endsAt: '2027-03-05T18:59:00.000Z',
      usageLimitTotal: 100,
      usageLimitPerCustomer: 1,
      timesUsed: 4,
      scope: CouponScope.PRODUCTS,
      excludeSaleItems: true,
      paymentMethodRestriction: CouponPaymentRestriction.ONLINE,
      isActive: false,
      state: 'DISABLED',
      createdAt: '2027-01-01T00:00:00.000Z',
      categories: [],
      products: [{ id: 'p1', nameEn: 'Kurta', nameUr: null }],
    };
    const values = couponFormValues(coupon);
    expect(values).toMatchObject({ value: '12.50', startsAt: '2027-03-01T10:30' });
    const { categories: _c, products: _p, ...rest } = coupon;
    expect({ ...rest, categoryIds: [], productIds: ['p1'] }).toMatchObject(
      couponBody(schema.cast(values) as CouponFormValues),
    );
  });
});
