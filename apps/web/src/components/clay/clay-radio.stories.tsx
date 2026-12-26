import { useTranslations } from 'next-intl';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { ClayRadio } from './clay-radio';

const meta = preview.meta({
  title: 'Clay/ClayRadio',
  component: ClayRadio,
  tags: ['autodocs'],
  args: { label: '', name: 'method', disabled: false },
  argTypes: { label: { control: false }, hint: { control: false } },
  render: function Render(args) {
    const t = useTranslations('store.checkout.payment');
    return (
      <div className={layout.grid}>
        <ClayRadio {...args} label={t('method.ONLINE')} hint={t('hint.ONLINE')} defaultChecked />
        <ClayRadio {...args} label={t('method.COD')} />
      </div>
    );
  },
});

export const Default = meta.story();

export const Disabled = meta.story({ args: { disabled: true } });
