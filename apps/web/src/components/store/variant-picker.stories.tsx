import { useState } from 'react';
import preview from '../../../.storybook/preview';
import { storyProduct } from './story-data';
import { VariantPicker } from './variant-picker';

/** Struck through = sold out; dashed = choosing it changes another choice too. */
const meta = preview.meta({
  title: 'Store/VariantPicker',
  component: VariantPicker,
  tags: ['autodocs'],
  args: {
    axes: storyProduct.axes,
    variants: storyProduct.variants,
    selected: storyProduct.variants[3]!,
    onSelect: () => undefined,
  },
  render: function Render(args) {
    const [selected, setSelected] = useState(args.selected);
    return <VariantPicker {...args} selected={selected} onSelect={setSelected} />;
  },
});

export const Default = meta.story();

export const WithSoldOut = meta.story({ args: { selected: storyProduct.variants[0]! } });
