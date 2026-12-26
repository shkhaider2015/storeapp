import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { ClaySelect } from './clay-select';

const meta = preview.meta({
  title: 'Clay/ClaySelect',
  component: ClaySelect,
  tags: ['autodocs'],
  args: { label: '', disabled: false, children: null },
  argTypes: {
    label: { control: false },
    hint: { control: false },
    error: { control: false },
    children: { control: false },
  },
  render: function Render(args) {
    const t = useTranslations('common.locale.name');
    const ta = useTranslations('store.account.profile');
    return (
      <ClaySelect {...args} label={ta('language')} hint={ta('languageHint')}>
        <option value="en">{t('en')}</option>
        <option value="ur">{t('ur')}</option>
      </ClaySelect>
    );
  },
});

export const Default = meta.story();

export const WithError = meta.story({
  render: function Render(args) {
    const t = useTranslations('store.account.addresses.form');
    const tv = useTranslations('validation');
    return (
      <ClaySelect {...args} label={t('city')} error={tv('required')}>
        <option value="">{t('chooseCity')}</option>
      </ClaySelect>
    );
  },
});

export const Disabled = meta.story({ args: { disabled: true } });
