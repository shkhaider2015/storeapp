import preview from '../../../.storybook/preview';
import { AddToCart } from './add-to-cart';

/** Nothing for a sold-out variant: the page says so next to the price. */
const meta = preview.meta({
  title: 'Store/AddToCart',
  component: AddToCart,
  tags: ['autodocs'],
  args: { variant: { id: 'navy-m', inStock: true } },
});

export const Default = meta.story();
