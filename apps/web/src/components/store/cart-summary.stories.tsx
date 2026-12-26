import { CouponType } from '@storeapp/shared';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { CartSummary } from './cart-summary';
import { storyCoupon } from './story-data';

const cart = {
  subtotal: 900_000,
  discountTotal: 90_000,
  total: 810_000,
  freeShippingRemaining: 190_000,
  canCheckout: true,
  coupon: storyCoupon,
};

const meta = preview.meta({
  title: 'Store/CartSummary',
  component: CartSummary,
  tags: ['autodocs'],
  args: { cart },
  render: function Render(args) {
    return (
      <div className={layout.narrow}>
        <CartSummary {...args} />
      </div>
    );
  },
});

export const Default = meta.story();

export const FreeDelivery = meta.story({
  args: {
    cart: {
      ...cart,
      discountTotal: 0,
      total: 900_000,
      freeShippingRemaining: null,
      coupon: { ...storyCoupon, type: CouponType.FREE_SHIPPING },
    },
  },
});

export const WithProblems = meta.story({ args: { cart: { ...cart, canCheckout: false } } });
