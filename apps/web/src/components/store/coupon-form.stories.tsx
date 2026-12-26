import { CouponPaymentRestriction, ErrorCode } from '@storeapp/shared';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { CouponForm } from './coupon-form';
import { storyCoupon } from './story-data';

const meta = preview.meta({
  title: 'Store/CouponForm',
  component: CouponForm,
  tags: ['autodocs'],
  args: { coupon: null, onApply: () => Promise.resolve(), onRemove: () => undefined },
  argTypes: { coupon: { control: false } },
  render: function Render(args) {
    return (
      <div className={layout.narrow}>
        <CouponForm {...args} />
      </div>
    );
  },
});

export const Default = meta.story();

export const Refused = meta.story({
  args: {
    error: {
      status: 409,
      code: ErrorCode.COUPON_MIN_ORDER,
      details: [{ field: 'minOrderValue', message: '500000' }],
    },
  },
});

export const Applied = meta.story({ args: { coupon: storyCoupon } });

export const OnlyOnline = meta.story({
  args: {
    coupon: { ...storyCoupon, paymentMethodRestriction: CouponPaymentRestriction.ONLINE },
  },
});

export const AppliedButTooLow = meta.story({
  args: {
    coupon: { ...storyCoupon, problem: ErrorCode.COUPON_MIN_ORDER, minOrderValue: 500_000 },
  },
});
