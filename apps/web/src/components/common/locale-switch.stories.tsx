import preview from '../../../.storybook/preview';
import { LocaleSwitch } from './locale-switch';

/**
 * Shows the other language's name in that language. In the app it reloads the page in the
 * other locale; here the router is mocked, so use the toolbar to change language.
 */
const meta = preview.meta({
  title: 'Common/LocaleSwitch',
  component: LocaleSwitch,
  tags: ['autodocs'],
  argTypes: { size: { control: 'inline-radio', options: ['small', 'middle', 'large'] } },
});

export const Default = meta.story();
