import { useTranslations } from 'next-intl';
import { useState } from 'react';
import layout from '../../../.storybook/story-layout.module.scss';
import preview from '../../../.storybook/preview';
import { ClayChip } from './clay-chip';

const meta = preview.meta({
  title: 'Clay/ClayChip',
  component: ClayChip,
  tags: ['autodocs'],
  args: { tint: 'primary', children: null },
  argTypes: {
    tint: { control: 'inline-radio', options: ['primary', 'accent', 'success'] },
    selected: { control: 'boolean' },
    children: { control: false },
  },
  render: function Render(args) {
    const t = useTranslations('store.listing');
    return <ClayChip {...args}>{t('inStock')}</ClayChip>;
  },
});

export const Default = meta.story();

export const Selected = meta.story({ args: { selected: true } });

/** Filter chips: each one is a toggle button (`aria-pressed`). */
export const FilterGroup = meta.story({
  render: function Render() {
    const t = useTranslations('store.home.features');
    const keys = ['languages', 'payments', 'tracking'] as const;
    const [selected, setSelected] = useState<string[]>(['payments']);
    return (
      <div className={layout.row}>
        {keys.map((key) => (
          <ClayChip
            key={key}
            selected={selected.includes(key)}
            onClick={() =>
              setSelected((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]))
            }
          >
            {t(`${key}.title`)}
          </ClayChip>
        ))}
      </div>
    );
  },
});
