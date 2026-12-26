import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { ClayCheckbox } from './clay-checkbox';

const meta = preview.meta({
  title: 'Clay/ClayCheckbox',
  component: ClayCheckbox,
  tags: ['autodocs'],
  args: { label: '', defaultChecked: false, disabled: false },
  argTypes: { label: { control: false } },
  render: function Render(args) {
    const t = useTranslations('store.account.addresses.form');
    return <ClayCheckbox {...args} label={t('isDefault')} />;
  },
});

export const Default = meta.story();

export const Checked = meta.story({ args: { defaultChecked: true } });

export const Disabled = meta.story({ args: { disabled: true } });
