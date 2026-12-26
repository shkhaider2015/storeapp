import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { CategoryTiles } from './category-tiles';
import { storyCategories } from './story-data';

const meta = preview.meta({
  title: 'Store/CategoryTiles',
  component: CategoryTiles,
  tags: ['autodocs'],
  args: { categories: storyCategories, label: '' },
  render: function Render(args) {
    return <CategoryTiles {...args} label={useTranslations('store.home')('categories')} />;
  },
});

export const Default = meta.story();
