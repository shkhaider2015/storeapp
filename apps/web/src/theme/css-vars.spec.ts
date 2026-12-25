import { DEFAULT_THEME } from '@storeapp/shared';
import { mix } from './color';
import { themeStylesheet, themeVariables } from './css-vars';

describe('theme CSS variables', () => {
  it('exposes every token in kebab case', () => {
    const vars = themeVariables(DEFAULT_THEME.light, 'light');
    expect(vars['primary-strong']).toBe(DEFAULT_THEME.light.primaryStrong);
    expect(vars['text-muted']).toBe(DEFAULT_THEME.light.textMuted);
    for (const name of Object.keys(DEFAULT_THEME.light)) {
      expect(vars).toHaveProperty(name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
    }
  });

  it('derives clay tints from the palette, stronger in dark mode', () => {
    const { light, dark } = DEFAULT_THEME;
    expect(themeVariables(light, 'light')['clay-tint-primary']).toBe(
      mix(light.surface, light.primary, 0.1),
    );
    expect(themeVariables(dark, 'dark')['clay-tint-primary']).toBe(
      mix(dark.surface, dark.primary, 0.16),
    );
  });

  it('flips horizontal shadow offsets with the text direction', () => {
    const shadow = themeVariables(DEFAULT_THEME.light, 'light')['clay-shadow-1']!;
    expect(shadow).toContain('calc(var(--sa-dir) * 8px)');
    expect(shadow).toContain('calc(var(--sa-dir) * -6px)');
  });

  it('renders both modes so switching only flips data-theme', () => {
    const css = themeStylesheet(DEFAULT_THEME);
    expect(css).toContain(':root[data-theme="light"]{');
    expect(css).toContain(':root[data-theme="dark"]{');
    expect(css).toContain(`--sa-background:${DEFAULT_THEME.dark.background}`);
    expect(css).not.toMatch(/<\/?style/i);
  });
});
