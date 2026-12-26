import preview from '../../../.storybook/preview';
import { useBrandName } from '@/components/common/site-settings';
import { StoreHeader } from './store-header';
import { storyCategories } from './story-data';

const meta = preview.meta({
  title: 'Store/StoreHeader',
  component: StoreHeader,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { brand: '', categories: storyCategories },
  // The brand comes from store settings, like the app's layout.
  render: function Render(args) {
    return <StoreHeader {...args} brand={useBrandName()} />;
  },
});

export const Default = meta.story();

export const WithoutCategories = meta.story({ args: { categories: [] } });
