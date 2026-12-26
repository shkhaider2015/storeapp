import { useTranslations } from 'next-intl';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { RangeFilter } from './range-filter';

const meta = preview.meta({
  title: 'Store/RangeFilter',
  component: RangeFilter,
  tags: ['autodocs'],
  args: {
    name: '',
    unit: 'ml',
    bounds: { min: '30', max: '100' },
    value: { min: '', max: '' },
    onApply: () => undefined,
  },
  render: function Render(args) {
    return (
      <div className={layout.narrow}>
        <RangeFilter {...args} name={useTranslations('store.filters')('price')} />
      </div>
    );
  },
});

export const Empty = meta.story();

export const Filled = meta.story({ args: { value: { min: '50', max: '75' } } });
