import { CartLineProblem } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { OrderLines } from './order-lines';
import { storyCartLine, storyOrder } from './story-data';

const meta = preview.meta({
  title: 'Store/OrderLines',
  component: OrderLines,
  tags: ['autodocs'],
  args: { lines: storyOrder.lines, label: storyOrder.orderNumber },
});

export const WithPrices = meta.story();

/** As on the public tracking page. */
export const WithoutPrices = meta.story({
  args: { lines: storyOrder.lines.map((line) => ({ ...line, subtotal: undefined })) },
});

export const WithProblem = meta.story({
  args: { lines: [{ ...storyCartLine, problem: CartLineProblem.NOT_ENOUGH_STOCK }] },
});
