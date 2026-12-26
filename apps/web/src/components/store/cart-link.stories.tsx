import preview from '../../../.storybook/preview';
import { CartBadge } from './cart-link';

const meta = preview.meta({
  title: 'Store/CartLink',
  component: CartBadge,
  tags: ['autodocs'],
  args: { count: 3 },
});

export const Default = meta.story();

export const Empty = meta.story({ args: { count: 0 } });

export const Many = meta.story({ args: { count: 128 } });
