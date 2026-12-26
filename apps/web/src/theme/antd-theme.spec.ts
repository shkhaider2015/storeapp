import { contrastRatio, DEFAULT_THEME, PRIMARY_PRESETS, WCAG_AA } from '@storeapp/shared';
import { antdThemeConfig } from './antd-theme';

const tokens = DEFAULT_THEME.light;

describe('Ant Design theme config', () => {
  it('maps the store palette onto Ant Design tokens', () => {
    const { token, cssVar, hashed } = antdThemeConfig({
      tokens,
      mode: 'light',
      locale: 'en',
      surface: 'admin',
    });
    expect(token).toMatchObject({
      colorPrimary: tokens.primaryStrong,
      colorTextLightSolid: tokens.onPrimary,
      colorLink: tokens.link,
      colorText: tokens.text,
      colorBorder: tokens.inputBorder,
      fontFamily: 'var(--sa-font-body)',
    });
    // CSS variables without hashed class names: the server and client render the same.
    expect(cssVar).toEqual({ prefix: 'ant', key: 'sa-admin-light' });
    expect(hashed).toBe(false);
  });

  it.each(['light', 'dark'] as const)('keeps hovered buttons readable (%s)', (mode) => {
    for (const preset of Object.values(PRIMARY_PRESETS)) {
      const theme = { ...DEFAULT_THEME[mode], ...preset[mode] };
      const { token } = antdThemeConfig({ tokens: theme, mode, locale: 'en', surface: 'admin' });
      expect(contrastRatio(theme.onPrimary, token!.colorPrimaryHover!)).toBeGreaterThanOrEqual(
        WCAG_AA.text,
      );
    }
  });

  it('gives Urdu taller controls and lines', () => {
    const en = antdThemeConfig({ tokens, mode: 'light', locale: 'en', surface: 'admin' }).token!;
    const ur = antdThemeConfig({ tokens, mode: 'light', locale: 'ur', surface: 'admin' }).token!;
    expect(ur.controlHeight!).toBeGreaterThan(en.controlHeight!);
    expect(ur.lineHeight!).toBeGreaterThan(en.lineHeight!);
    expect(ur.lineHeightHeading1).toBeDefined();
    expect(en.lineHeightHeading1).toBeUndefined();
  });

  it('keeps Ant Design shadows off the clay storefront only', () => {
    const store = antdThemeConfig({ tokens, mode: 'dark', locale: 'en', surface: 'store' });
    const admin = antdThemeConfig({ tokens, mode: 'dark', locale: 'en', surface: 'admin' });
    expect(store.components?.Button).toEqual({
      primaryShadow: 'none',
      dangerShadow: 'none',
      defaultShadow: 'none',
    });
    expect(admin.components?.Button).toBeUndefined();
    expect(store.token!.borderRadius).toBeGreaterThan(admin.token!.borderRadius!);
  });
});
