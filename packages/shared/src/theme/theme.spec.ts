import { contrastRatio } from './contrast';
import {
  ACCENT_PRESETS,
  buildTheme,
  DEFAULT_THEME,
  PRIMARY_PRESETS,
  themeContrastWarnings,
  themeSchema,
} from './tokens';

describe('contrastRatio', () => {
  it('matches the WCAG reference values', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });

  // Values from docs/10-theme-i18n-ui.md §2
  it.each([
    ['#1A2B4C', '#FFFFFF', 14.06],
    ['#FFFFFF', '#2B8AE2', 3.6],
    ['#FFFFFF', '#FF5A5F', 3.05],
    ['#FFFFFF', '#D9363C', 4.62],
    ['#FFFFFF', '#1F6FBF', 5.14],
    ['#1A2B4C', '#FFC83D', 9.09],
  ])('%s on %s ≈ %s', (fg, bg, expected) => {
    expect(contrastRatio(fg, bg)).toBeCloseTo(expected, 1);
  });
});

describe('themes', () => {
  it('seeds Sky Blue + Coral', () => {
    expect(DEFAULT_THEME.primaryChoice).toBe('skyBlue');
    expect(DEFAULT_THEME.accentChoice).toBe('coral');
    expect(DEFAULT_THEME.light.accentStrong).toBe('#D9363C');
    expect(themeSchema.parse(DEFAULT_THEME)).toEqual(DEFAULT_THEME);
  });

  const primaries = Object.keys(PRIMARY_PRESETS) as (keyof typeof PRIMARY_PRESETS)[];
  const accents = Object.keys(ACCENT_PRESETS) as (keyof typeof ACCENT_PRESETS)[];
  const combos = primaries.flatMap((p) => accents.map((a) => [p, a] as const));

  it.each(combos)('%s + %s passes every WCAG AA check in light and dark', (p, a) => {
    expect(themeContrastWarnings(buildTheme(p, a))).toEqual([]);
  });

  it('warns about the brief’s original white-on-coral CTA', () => {
    const theme = structuredClone(DEFAULT_THEME);
    theme.light.accentStrong = '#FF5A5F';
    expect(themeContrastWarnings(theme)).toEqual([
      {
        mode: 'light',
        foreground: 'onAccent',
        background: 'accentStrong',
        ratio: 3.05,
        required: 4.5,
      },
    ]);
  });

  it('rejects non-hex colours', () => {
    const bad = structuredClone(DEFAULT_THEME) as { light: { text: string } };
    bad.light.text = 'navy';
    expect(themeSchema.safeParse(bad).success).toBe(false);
  });
});
