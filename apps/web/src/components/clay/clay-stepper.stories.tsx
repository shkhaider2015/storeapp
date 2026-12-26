import { useTranslations } from 'next-intl';
import { useState } from 'react';
import preview from '../../../.storybook/preview';
import { ClayStepper } from './clay-stepper';

const meta = preview.meta({
  title: 'Clay/ClayStepper',
  component: ClayStepper,
  tags: ['autodocs'],
  args: {
    value: 2,
    max: 10,
    label: '',
    decreaseLabel: '',
    increaseLabel: '',
    onChange: () => undefined,
  },
  argTypes: {
    label: { control: false },
    decreaseLabel: { control: false },
    increaseLabel: { control: false },
  },
  render: function Render(args) {
    const t = useTranslations('store.cart');
    const [value, setValue] = useState(args.value);
    return (
      <ClayStepper
        {...args}
        value={value}
        onChange={setValue}
        label={t('quantity')}
        decreaseLabel={t('decrease')}
        increaseLabel={t('increase')}
      />
    );
  },
});

export const Default = meta.story();

export const AtTheLowest = meta.story({ args: { value: 1 } });

export const AtTheHighest = meta.story({ args: { value: 10 } });

export const Disabled = meta.story({ args: { disabled: true } });
