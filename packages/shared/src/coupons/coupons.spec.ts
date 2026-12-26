import {
  type CouponTerms,
  couponState,
  couponTermsProblems,
  normalizeCouponCode,
  Patterns,
} from '../index';

const terms = (overrides: Partial<CouponTerms> = {}): CouponTerms => ({
  type: 'PERCENTAGE',
  value: 1000,
  maxDiscount: null,
  startsAt: null,
  endsAt: null,
  scope: 'ALL',
  categoryIds: [],
  productIds: [],
  ...overrides,
});

describe('coupon codes', () => {
  it('ignores case and spaces around the code', () => {
    expect(normalizeCouponCode('  eid-2027 ')).toBe('EID-2027');
  });

  it.each([
    ['EID', true],
    ['EID-2027', true],
    ['A'.repeat(30), true],
    ['AB', false],
    ['A'.repeat(31), false],
    ['-EID', false],
    ['EID-', false],
    ['EID 27', false],
    ['eid', false],
    ['عید', false],
  ])('%j is valid: %s', (code, valid) => {
    expect(Patterns.COUPON_CODE.test(code)).toBe(valid);
  });
});

describe('couponTermsProblems', () => {
  it.each<[string, Partial<CouponTerms>, string[]]>([
    ['10 %', {}, []],
    ['100 %', { value: 10_000 }, []],
    ['over 100 %', { value: 10_001 }, ['value']],
    ['0 %', { value: 0 }, ['value']],
    ['a cap on a percentage', { maxDiscount: 50_000 }, []],
    ['a fixed amount', { type: 'FIXED', value: 50_000 }, []],
    ['a cap on a fixed amount', { type: 'FIXED', maxDiscount: 1 }, ['maxDiscount']],
    ['free shipping', { type: 'FREE_SHIPPING', value: 0 }, []],
    ['free shipping with a value', { type: 'FREE_SHIPPING', value: 5 }, ['value']],
    [
      'an end after the start',
      { startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-02T00:00:00Z' },
      [],
    ],
    [
      'an end at the start',
      { startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-01T00:00:00Z' },
      ['endsAt'],
    ],
    ['categories', { scope: 'CATEGORIES', categoryIds: ['a'] }, []],
    ['no categories chosen', { scope: 'CATEGORIES' }, ['categoryIds']],
    ['no products chosen', { scope: 'PRODUCTS' }, ['productIds']],
    ['products outside their scope', { productIds: ['a'] }, ['productIds']],
  ])('%s', (_name, overrides, problems) => {
    expect(couponTermsProblems(terms(overrides))).toEqual(problems);
  });
});

describe('couponState', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const coupon = {
    isActive: true,
    startsAt: null,
    endsAt: null,
    usageLimitTotal: null,
    timesUsed: 0,
  };

  it.each([
    [{}, 'ACTIVE'],
    [{ isActive: false }, 'DISABLED'],
    [{ startsAt: now }, 'ACTIVE'],
    [{ startsAt: new Date(now.getTime() + 1) }, 'SCHEDULED'],
    [{ endsAt: new Date(now.getTime() + 1) }, 'ACTIVE'],
    [{ endsAt: now }, 'EXPIRED'],
    [{ usageLimitTotal: 2, timesUsed: 1 }, 'ACTIVE'],
    [{ usageLimitTotal: 2, timesUsed: 2 }, 'USED_UP'],
  ])('%j is %s', (overrides, state) => {
    expect(couponState({ ...coupon, ...overrides }, now)).toBe(state);
  });
});
