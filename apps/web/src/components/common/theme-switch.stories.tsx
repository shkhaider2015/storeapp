import preview from '../../../.storybook/preview';
import { ThemeSwitch } from './theme-switch';

/** Light/dark switch. Clicking it flips the theme of the story without a reload. */
const meta = preview.meta({
  title: 'Common/ThemeSwitch',
  component: ThemeSwitch,
  tags: ['autodocs'],
  argTypes: { size: { control: 'inline-radio', options: ['small', 'middle', 'large'] } },
});

export const Default = meta.story();

export const Large = meta.story({ args: { size: 'large' } });
