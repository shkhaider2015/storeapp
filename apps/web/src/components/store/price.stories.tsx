import preview from '../../../.storybook/preview';
import { Price } from './price';

const meta = preview.meta({
  title: 'Store/Price',
  component: Price,
  tags: ['autodocs'],
  args: { min: 450_000 },
  argTypes: { size: { control: 'inline-radio', options: ['md', 'lg'] } },
});

export const Default = meta.story();

export const From = meta.story({ args: { max: 890_000 } });

export const Reduced = meta.story({ args: { compareAt: 525_050, size: 'lg' } });
