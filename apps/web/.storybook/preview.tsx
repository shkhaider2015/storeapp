import '../src/styles/globals.scss';
import { DEFAULT_THEME, type Locale, LOCALE_DIRECTION } from '@storeapp/shared';
import { definePreview } from '@storybook/nextjs-vite';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useLayoutEffect } from 'react';
import { AntdProvider } from '../src/components/common/antd-provider';
import { Providers } from '../src/components/common/providers';
import en from '../src/i18n/messages/en.json';
import ur from '../src/i18n/messages/ur.json';
import { FALLBACK_SETTINGS } from '../src/lib/settings/public-settings';
import { type ThemeSurface } from '../src/theme/antd-theme';
import { type ThemeMode, themeStylesheet } from '../src/theme/css-vars';
import { fontVariables } from '../src/theme/fonts';

const MESSAGES = { en, ur };
// Storybook's next/font plugin merges the two Nunito instances in theme/fonts.ts, so the
// Latin-only one never defines its variable. In Storybook `--font-nunito` has no metric
// fallback face, so it is the same thing.
const STYLESHEET = `${themeStylesheet(DEFAULT_THEME)}\n:root{--font-nunito-latin:var(--font-nunito)}`;

/**
 * What the root layout does on the server: `<html lang dir data-theme>`, fonts, the
 * theme's CSS variables, then the same providers as the app.
 */
function Frame({
  mode,
  locale,
  dir,
  surface,
  children,
}: {
  mode: ThemeMode;
  locale: Locale;
  dir: 'ltr' | 'rtl';
  surface: ThemeSurface;
  children: ReactNode;
}) {
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.lang = locale;
    html.dir = dir;
    html.dataset.theme = mode;
    html.classList.add(...fontVariables.split(' ').filter(Boolean));
  }, [mode, locale, dir]);

  return (
    <NextIntlClientProvider locale={locale} messages={MESSAGES[locale]} timeZone="Asia/Karachi">
      <style>{STYLESHEET}</style>
      {/* Remount on change: the store and Ant Design read the mode when created. */}
      <Providers
        key={`${mode}-${locale}`}
        settings={{ brandName: FALLBACK_SETTINGS.brandName, theme: DEFAULT_THEME, locale }}
        themeMode={mode}
      >
        <AntdProvider surface={surface}>{children}</AntdProvider>
      </Providers>
    </NextIntlClientProvider>
  );
}

export default definePreview({
  addons: [],
  parameters: {
    nextjs: { appDirectory: true },
    layout: 'padded',
    // Pages paint their own background from the theme.
    backgrounds: { disable: true },
  },
  globalTypes: {
    theme: {
      description: 'Light or dark theme',
      toolbar: { title: 'Theme', icon: 'mirror', items: ['light', 'dark'], dynamicTitle: true },
    },
    locale: {
      description: 'Language',
      toolbar: {
        title: 'Language',
        icon: 'globe',
        items: [
          { value: 'en', title: 'English' },
          { value: 'ur', title: 'Urdu' },
        ],
        dynamicTitle: true,
      },
    },
    direction: {
      description: 'Text direction (normally follows the language)',
      toolbar: {
        title: 'Direction',
        icon: 'transfer',
        items: [
          { value: 'auto', title: 'From language' },
          { value: 'ltr', title: 'LTR' },
          { value: 'rtl', title: 'RTL' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { theme: 'light', locale: 'en', direction: 'auto' },
  decorators: [
    (Story, { globals, parameters }) => {
      const locale = (globals.locale ?? 'en') as Locale;
      const direction = globals.direction as 'auto' | 'ltr' | 'rtl' | undefined;
      const dir = !direction || direction === 'auto' ? LOCALE_DIRECTION[locale] : direction;
      return (
        <Frame
          mode={(globals.theme ?? 'light') as ThemeMode}
          locale={locale}
          dir={dir}
          surface={(parameters.surface as ThemeSurface | undefined) ?? 'store'}
        >
          <Story />
        </Frame>
      );
    },
  ],
});
