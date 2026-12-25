'use client';

import { App, ConfigProvider, theme as antdTheme } from 'antd';
import enUS from 'antd/locale/en_US';
import urPK from 'antd/locale/ur_PK';
import dayjs from 'dayjs';
import 'dayjs/locale/ur';
import { type ReactNode, useMemo } from 'react';
import { useAppSelector } from '@/store/hooks';
import { antdThemeConfig, type ThemeSurface } from '@/theme/antd-theme';
import { useSiteSettings } from './site-settings';

/**
 * Ant Design theme, direction and locale for one surface (admin = plain AntD, store =
 * AntD under the clay styles). Reads light/dark from the ui slice, so switching theme
 * re-renders without a reload.
 */
export function AntdProvider({
  surface,
  children,
}: {
  surface: ThemeSurface;
  children: ReactNode;
}) {
  const { theme, locale } = useSiteSettings();
  const mode = useAppSelector((state) => state.ui.themeMode);
  const config = useMemo(() => {
    const base = antdThemeConfig({ tokens: theme[mode], mode, locale, surface });
    return {
      ...base,
      algorithm: mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    };
  }, [theme, mode, locale, surface]);
  dayjs.locale(locale === 'ur' ? 'ur' : 'en');
  return (
    <ConfigProvider
      theme={config}
      direction={locale === 'ur' ? 'rtl' : 'ltr'}
      locale={locale === 'ur' ? urPK : enUS}
    >
      <App>{children}</App>
    </ConfigProvider>
  );
}
