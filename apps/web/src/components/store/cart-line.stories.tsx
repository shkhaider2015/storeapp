import { CartLineProblem } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { CartLine } from './cart-line';
import { storyCartLine } from './story-data';

const meta = preview.meta({
  title: 'Store/CartLine',
  component: CartLine,
  tags: ['autodocs'],
  args: {
    line: storyCartLine,
    onQuantity: () => Promise.resolve(),
    onRemove: () => undefined,
  },
  render: function Render(args) {
    return (
      <ul style={{ padding: 0 }}>
        <CartLine {...args} />
      </ul>
    );
  },
});

export const Default = meta.story();

export const FinalSale = meta.story({ args: { line: { ...storyCartLine, isReturnable: false } } });

export const NotEnoughStock = meta.story({
  args: { line: { ...storyCartLine, problem: CartLineProblem.NOT_ENOUGH_STOCK } },
});

export const SoldOut = meta.story({
  args: { line: { ...storyCartLine, subtotal: 0, problem: CartLineProblem.OUT_OF_STOCK } },
});

export const NoLongerSold = meta.story({
  args: {
    line: { ...storyCartLine, image: null, subtotal: 0, problem: CartLineProblem.UNAVAILABLE },
  },
});
