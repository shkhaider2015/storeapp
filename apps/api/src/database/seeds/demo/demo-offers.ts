import {
  CouponPaymentRestriction,
  CouponScope,
  CouponType,
  PAISA_PER_RUPEE,
  Province,
} from '@storeapp/shared';
import { type CreateCouponInput } from '../../../modules/coupons/services/coupons.service';

const rs = (rupees: number) => rupees * PAISA_PER_RUPEE;

/** Other cities pay the store's default fee. */
export const DEMO_ZONES: {
  name: string;
  fee: number;
  cities: [Province, nameEn: string][];
}[] = [
  { name: 'Karachi', fee: rs(150), cities: [[Province.SINDH, 'Karachi']] },
  {
    name: 'Lahore, Islamabad, Rawalpindi',
    fee: rs(200),
    cities: [
      [Province.PUNJAB, 'Lahore'],
      [Province.PUNJAB, 'Rawalpindi'],
      [Province.ISLAMABAD, 'Islamabad'],
    ],
  },
];

/** `categories` are slugs. */
export const DEMO_COUPONS: (Omit<CreateCouponInput, 'categoryIds'> & { categories?: string[] })[] =
  [
    {
      code: 'WELCOME10',
      description: 'Demo: 10 % off, at most Rs 500, once per customer',
      type: CouponType.PERCENTAGE,
      value: 1000,
      maxDiscount: rs(500),
      usageLimitPerCustomer: 1,
      scope: CouponScope.ALL,
    },
    {
      code: 'SAVE500',
      description: 'Demo: Rs 500 off orders from Rs 5,000',
      type: CouponType.FIXED,
      value: rs(500),
      minOrderValue: rs(5000),
      scope: CouponScope.ALL,
    },
    {
      code: 'PERFUME15',
      description: 'Demo: 15 % off perfume that is not on sale',
      type: CouponType.PERCENTAGE,
      value: 1500,
      excludeSaleItems: true,
      scope: CouponScope.CATEGORIES,
      categories: ['perfume'],
    },
    {
      code: 'SHIPFREE',
      description: 'Demo: free delivery when paying online',
      type: CouponType.FREE_SHIPPING,
      value: 0,
      paymentMethodRestriction: CouponPaymentRestriction.ONLINE,
      scope: CouponScope.ALL,
    },
  ];
