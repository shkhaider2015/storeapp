import { useTranslations } from 'next-intl';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { ClayCard } from './clay-card';

const meta = preview.meta({
  title: 'Clay/ClayCard',
  component: ClayCard,
  tags: ['autodocs'],
  args: { elevation: 1, tint: 'none', as: 'div', children: null },
  argTypes: {
    elevation: { control: 'inline-radio', options: [1, 2] },
    tint: { control: 'inline-radio', options: ['none', 'primary', 'accent', 'success'] },
    as: { control: 'inline-radio', options: ['div', 'section', 'article'] },
    children: { control: false },
  },
  render: function Render(args) {
    const t = useTranslations('store.home.features.payments');
    return (
      <ClayCard {...args} className={layout.narrow}>
        <h3>{t('title')}</h3>
        <p>{t('description')}</p>
      </ClayCard>
    );
  },
});

export const Default = meta.story();

export const Raised = meta.story({ args: { elevation: 2 } });

export const Tints = meta.story({
  render: function Render() {
    const t = useTranslations('store.home.features');
    const keys = ['languages', 'payments', 'tracking'] as const;
    const tints = ['primary', 'accent', 'success'] as const;
    return (
      <div className={layout.grid}>
        {keys.map((key, i) => (
          <ClayCard key={key} tint={tints[i]} as="article">
            <h3>{t(`${key}.title`)}</h3>
            <p>{t(`${key}.description`)}</p>
          </ClayCard>
        ))}
      </div>
    );
  },
});
