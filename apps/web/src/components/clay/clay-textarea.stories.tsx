import { useTranslations } from 'next-intl';
import preview from '../../../.storybook/preview';
import { ClayTextarea } from './clay-textarea';

const meta = preview.meta({
  title: 'Clay/ClayTextarea',
  component: ClayTextarea,
  tags: ['autodocs'],
  args: { label: '', disabled: false },
  argTypes: {
    label: { control: false },
    hint: { control: false },
    error: { control: false },
  },
  render: function Render(args) {
    const t = useTranslations('store.checkout.contact');
    return <ClayTextarea {...args} label={t('note')} hint={t('noteHint')} />;
  },
});

export const Default = meta.story();

export const Disabled = meta.story({ args: { disabled: true } });
