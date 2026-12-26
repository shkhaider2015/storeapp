import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { CheckoutSummary } from './checkout-summary';
import { storyQuote } from './story-data';

const meta = preview.meta({
  title: 'Store/CheckoutSummary',
  component: CheckoutSummary,
  tags: ['autodocs'],
  args: { quote: storyQuote },
  render: function Render(args) {
    return (
      <div className={layout.narrow}>
        <CheckoutSummary {...args} />
      </div>
    );
  },
});

export const Default = meta.story();

export const WithoutCity = meta.story({
  args: { quote: { ...storyQuote, shippingFee: null, total: 815_000 } },
});
