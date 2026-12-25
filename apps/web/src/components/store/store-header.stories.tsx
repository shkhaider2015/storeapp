import preview from '../../../.storybook/preview';
import { useBrandName } from '@/components/common/site-settings';
import { StoreHeader } from './store-header';

const meta = preview.meta({
  title: 'Store/StoreHeader',
  component: StoreHeader,
  tags: ['autodocs'],
  parameters: { layout: 'fullscreen' },
  args: { brand: '' },
  // The brand comes from store settings, like the app's layout.
  render: function Render() {
    return <StoreHeader brand={useBrandName()} />;
  },
});

export const Default = meta.story();
