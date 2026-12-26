import { CartMergeNotice } from '@storeapp/shared';
import preview from '../../../.storybook/preview';
import { CartMergeNotices } from './cart-merge-notices';
import { storyCartLine } from './story-data';

const { slug, nameEn, nameUr, options, image } = storyCartLine;
const item = { slug, nameEn, nameUr, options, image };

const meta = preview.meta({
  title: 'Store/CartMergeNotices',
  component: CartMergeNotices,
  tags: ['autodocs'],
  args: {
    notices: [
      { ...item, notice: CartMergeNotice.REDUCED },
      { ...item, options: [], notice: CartMergeNotice.REMOVED },
    ],
    onDismiss: () => undefined,
  },
});

export const Default = meta.story();
