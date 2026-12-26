import { type Locale } from '@storeapp/shared';
import { useLocale } from 'next-intl';
import preview from '../../../.storybook/preview';
import { localName } from '@/features/catalog/localized';
import { Breadcrumbs } from './breadcrumbs';
import { storyCategories, storyProduct } from './story-data';

const meta = preview.meta({
  title: 'Store/Breadcrumbs',
  component: Breadcrumbs,
  tags: ['autodocs'],
  args: { categories: storyCategories.slice(0, 1), current: '' },
  render: function Render(args) {
    return <Breadcrumbs {...args} current={localName(storyProduct, useLocale() as Locale)} />;
  },
});

export const Default = meta.story();

export const TopLevel = meta.story({ args: { categories: [] } });
