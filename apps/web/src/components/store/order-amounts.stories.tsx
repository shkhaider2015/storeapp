import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { OrderAmounts } from './order-amounts';
import { storyOrder } from './story-data';

const meta = preview.meta({
  title: 'Store/OrderAmounts',
  component: OrderAmounts,
  tags: ['autodocs'],
  args: { amounts: storyOrder, couponCode: storyOrder.couponCode },
  render: function Render(args) {
    return (
      <div className={layout.narrow}>
        <OrderAmounts {...args} />
      </div>
    );
  },
});

export const CashOnDelivery = meta.story();

export const WithoutCity = meta.story({
  args: {
    amounts: { subtotal: 900_000, discountTotal: 0, shippingFee: null, codFee: 0, total: 900_000 },
    couponCode: null,
  },
});

export const FreeDelivery = meta.story({
  args: {
    amounts: { subtotal: 900_000, discountTotal: 0, shippingFee: 0, codFee: 0, total: 900_000 },
    couponCode: null,
  },
});
