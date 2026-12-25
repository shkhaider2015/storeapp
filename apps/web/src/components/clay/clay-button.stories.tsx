import { useTranslations } from 'next-intl';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { ClayButton, ClayButtonLink } from './clay-button';

const meta = preview.meta({
  title: 'Clay/ClayButton',
  component: ClayButton,
  tags: ['autodocs'],
  args: { variant: 'primary', block: false, disabled: false },
  argTypes: {
    variant: { control: 'inline-radio', options: ['primary', 'accent', 'neutral'] },
  },
  render: function Render(args) {
    const t = useTranslations('store.home.contact');
    return <ClayButton {...args}>{t('email')}</ClayButton>;
  },
});

export const Primary = meta.story();

export const Accent = meta.story({ args: { variant: 'accent' } });

export const Neutral = meta.story({ args: { variant: 'neutral' } });

export const Disabled = meta.story({ args: { disabled: true } });

export const Block = meta.story({ args: { block: true } });

/** Every variant side by side; switch the toolbar to Urdu to check Nastaliq line height. */
export const AllVariants = meta.story({
  render: function Render() {
    const t = useTranslations('store.home.contact');
    return (
      <div className={layout.row}>
        <ClayButton variant="primary">{t('whatsapp')}</ClayButton>
        <ClayButton variant="accent">{t('whatsapp')}</ClayButton>
        <ClayButton variant="neutral">{t('email')}</ClayButton>
        <ClayButton variant="primary" disabled>
          {t('email')}
        </ClayButton>
      </div>
    );
  },
});

/** The same look on a link (`<a>`), for navigation. */
export const AsLink = meta.story({
  render: function Render(args) {
    const t = useTranslations('store.home.contact');
    return (
      <ClayButtonLink variant={args.variant} block={args.block} href="#contact">
        {t('email')}
      </ClayButtonLink>
    );
  },
});
