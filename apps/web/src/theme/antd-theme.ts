import { contrastRatio, type Locale, type ThemeTokens } from '@storeapp/shared';
import type { ThemeConfig } from 'antd';
import { mix } from './color';
import { type ThemeMode } from './css-vars';

export type ThemeSurface = 'admin' | 'store';

interface Options {
  tokens: ThemeTokens;
  mode: ThemeMode;
  locale: Locale;
  surface: ThemeSurface;
}

/** A step away from the label's colour, so a filled button stays readable while hovered. */
function hover(t: ThemeTokens, fill: string): string {
  const [text, background] = [t.text, t.background].map((c) => contrastRatio(t.onPrimary, c));
  return mix(fill, text! > background! ? t.text : t.background, 0.15);
}

/**
 * Ant Design tokens from the store theme (docs/10 §1). The caller adds the light/dark
 * algorithm; this stays a plain object so it can be tested and serialised.
 * Urdu (Nastaliq) needs taller controls and lines (docs/10 §3).
 */
export function antdThemeConfig({ tokens: t, mode, locale, surface }: Options): ThemeConfig {
  const urdu = locale === 'ur';
  const controlHeight = urdu ? 44 : 40;
  const config: ThemeConfig = {
    cssVar: { prefix: 'ant', key: `sa-${surface}-${mode}` },
    hashed: false,
    token: {
      colorPrimary: t.primaryStrong,
      colorPrimaryHover: hover(t, t.primaryStrong),
      colorErrorHover: hover(t, t.error),
      colorTextLightSolid: t.onPrimary,
      colorLink: t.link,
      colorInfo: t.link,
      colorSuccess: t.success,
      colorWarning: t.warning,
      colorError: t.error,
      colorText: t.text,
      colorTextSecondary: t.textMuted,
      colorTextDescription: t.textMuted,
      colorTextPlaceholder: t.textMuted,
      colorBgBase: t.background,
      colorBgContainer: t.background,
      colorBgElevated: t.background,
      colorBgLayout: t.surface,
      // Status tints mixed from the theme, so alerts and tags match it in both modes.
      colorSuccessBg: mix(t.background, t.success, 0.1),
      colorSuccessBorder: mix(t.background, t.success, 0.4),
      colorWarningBg: mix(t.background, t.warning, 0.12),
      colorWarningBorder: mix(t.background, t.warning, 0.5),
      colorErrorBg: mix(t.background, t.error, 0.08),
      colorErrorBorder: mix(t.background, t.error, 0.4),
      colorInfoBg: mix(t.background, t.link, 0.08),
      colorInfoBorder: mix(t.background, t.link, 0.4),
      colorBorder: t.inputBorder,
      colorBorderSecondary: t.border,
      colorSplit: t.border,
      fontFamily: 'var(--sa-font-body)',
      fontSize: urdu ? 15 : 14,
      lineHeight: urdu ? 1.9 : 1.5715,
      controlHeight,
      borderRadius: 8,
      // Nastaliq's tall ascenders and descenders need taller heading lines.
      ...(urdu
        ? {
            lineHeightHeading1: 1.7,
            lineHeightHeading2: 1.8,
            lineHeightHeading3: 1.9,
            lineHeightHeading4: 1.9,
            lineHeightHeading5: 1.9,
          }
        : {}),
    },
    components: {
      // Their own defaults are too pale to read.
      Descriptions: { labelColor: t.textMuted },
      Tag: { colorWarning: t.warningText },
      Table: { cellPaddingBlock: urdu ? 20 : 12 },
      Layout: {
        headerBg: t.background,
        headerPadding: '0 16px',
        siderBg: t.background,
        bodyBg: t.surface,
        lightSiderBg: t.background,
        triggerBg: t.surface,
        triggerColor: t.text,
        lightTriggerBg: t.surface,
        lightTriggerColor: t.text,
      },
      // The admin sider draws the edge; the inline menu's own border stops where it ends.
      Menu: { itemBg: t.background, activeBarBorderWidth: 0 },
    },
  };
  if (surface === 'store') {
    // Clay styles come from SCSS mixins; keep AntD's own shadows and radii out of the way.
    config.components = {
      ...config.components,
      Button: { primaryShadow: 'none', dangerShadow: 'none', defaultShadow: 'none' },
    };
    config.token = { ...config.token, borderRadius: 20, controlHeight: urdu ? 48 : 44 };
  }
  return config;
}
