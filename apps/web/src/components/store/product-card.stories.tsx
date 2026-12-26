import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { ProductCard } from './product-card';
import { ProductGrid } from './product-grid';
import { storyCards } from './story-data';

const meta = preview.meta({
  title: 'Store/ProductCard',
  component: ProductCard,
  tags: ['autodocs'],
  args: { product: storyCards.plain },
  render: (args) => (
    <div className={layout.narrow}>
      <ProductCard {...args} />
    </div>
  ),
});

export const Default = meta.story();

/** Several prices ("from") and an old price. */
export const OnSale = meta.story({ args: { product: storyCards.sale } });

export const SoldOutWithoutPicture = meta.story({ args: { product: storyCards.soldOut } });

export const Grid = meta.story({
  render: () => <ProductGrid products={Object.values(storyCards)} />,
});
