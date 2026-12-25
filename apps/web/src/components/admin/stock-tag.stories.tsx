import { StockLevel } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { StockTag } from './stock-tag';

/** Stock level of a variant, or of a product's most urgent variant. */
const meta = preview.meta({
  title: 'Admin/StockTag',
  component: StockTag,
  tags: ['autodocs'],
  parameters: { surface: 'admin' },
  args: { level: StockLevel.IN_STOCK },
});

export const InStock = meta.story();

export const Low = meta.story({ args: { level: StockLevel.LOW } });

export const Out = meta.story({ args: { level: StockLevel.OUT } });
