import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { ClayInput } from './clay-input';

const meta = preview.meta({
  title: 'Clay/ClayInput',
  component: ClayInput,
  tags: ['autodocs'],
  args: { label: '', type: 'email', disabled: false },
  argTypes: { label: { control: false }, hint: { control: false }, error: { control: false } },
  render: function Render(args) {
    const t = useTranslations();
    return <ClayInput {...args} label={t('admin.login.email')} autoComplete="email" />;
  },
});

export const Default = meta.story();

export const WithHint = meta.story({
  render: function Render(args) {
    const t = useTranslations();
    return (
      <ClayInput {...args} type="tel" label={t('admin.login.email')} hint={t('validation.phone')} />
    );
  },
});

export const WithError = meta.story({
  render: function Render(args) {
    const t = useTranslations();
    return (
      <ClayInput
        {...args}
        label={t('admin.login.email')}
        defaultValue="name@"
        error={t('validation.email')}
      />
    );
  },
});

export const Disabled = meta.story({ args: { disabled: true } });
