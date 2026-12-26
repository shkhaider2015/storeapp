import { CodProblem, PaymentMethod } from '@storeapp/shared';
import { useState } from 'react';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { PaymentMethodPicker } from './payment-method-picker';
import { storyQuote } from './story-data';

const meta = preview.meta({
  title: 'Store/PaymentMethodPicker',
  component: PaymentMethodPicker,
  tags: ['autodocs'],
  args: {
    offers: storyQuote.paymentMethods,
    value: PaymentMethod.ONLINE,
    onChange: () => undefined,
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return (
      <div className={layout.wide}>
        <PaymentMethodPicker {...args} value={value} onChange={setValue} />
      </div>
    );
  },
});

export const Default = meta.story();

export const CodNotOffered = meta.story({
  args: {
    offers: [
      storyQuote.paymentMethods[0]!,
      {
        method: PaymentMethod.COD,
        available: false,
        problem: CodProblem.OVER_MAX_VALUE,
        fee: 5_000,
      },
    ],
  },
});
