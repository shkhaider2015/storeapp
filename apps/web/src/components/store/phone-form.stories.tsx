import preview from '../../../.storybook/preview';
import { PhoneForm } from './phone-form';

const meta = preview.meta({
  title: 'Store/PhoneForm',
  component: PhoneForm,
  tags: ['autodocs'],
  args: { onSubmit: () => Promise.resolve() },
});

export const Default = meta.story();

export const Filled = meta.story({ args: { initialPhone: '0300 1234567' } });
