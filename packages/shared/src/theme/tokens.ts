import { z } from 'zod';
import { contrastRatio, WCAG_AA } from './contrast';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'must be a #rrggbb colour');

/**
 * Colour tokens for one theme (light or dark). Components never use colours directly:
 * Ant Design tokens and --sa-* CSS variables are generated from these (CLAUDE.md rule 19).
 */
export const themeTokensSchema = z.object({
  background: hex,
  surface: hex,
  text: hex,
  textMuted: hex,
  /** Brand colour for large text, icons, illustrations, glows. */
  primary: hex,
  /** Primary buttons' fill. */
  primaryStrong: hex,
  /** Label on primaryStrong. */
  onPrimary: hex,
  /** Accent for badges, highlights, clay tints. */
  accent: hex,
  /** CTA buttons' fill ("Add to Cart", "Checkout"). */
  accentStrong: hex,
  /** Label on accentStrong. */
  onAccent: hex,
  /** Links and focus rings. */
  link: hex,
  success: hex,
  warning: hex,
  /** Warning colour usable as text on background/surface. */
  warningText: hex,
  error: hex,
  /** Decorative dividers (no contrast requirement). */
  border: hex,
  /** Input borders: UI part, ≥ 3:1 against surface. */
  inputBorder: hex,
});

export type ThemeTokens = z.infer<typeof themeTokensSchema>;

export const PRIMARY_CHOICES = ['skyBlue', 'sunshineYellow', 'custom'] as const;
export const ACCENT_CHOICES = ['coral', 'tangerine', 'custom'] as const;
export type PrimaryChoice = (typeof PRIMARY_CHOICES)[number];
export type AccentChoice = (typeof ACCENT_CHOICES)[number];

export const themeSchema = z.object({
  primaryChoice: z.enum(PRIMARY_CHOICES),
  accentChoice: z.enum(ACCENT_CHOICES),
  light: themeTokensSchema,
  dark: themeTokensSchema,
});

export type Theme = z.infer<typeof themeSchema>;

type Mode = 'light' | 'dark';
type PrimaryTokens = Pick<ThemeTokens, 'primary' | 'primaryStrong' | 'onPrimary'>;
type AccentTokens = Pick<ThemeTokens, 'accent' | 'accentStrong' | 'onAccent'>;

/** Palette values and fixes from docs/10-theme-i18n-ui.md §2 (all pass WCAG AA). */
const BASE: Record<Mode, Omit<ThemeTokens, keyof PrimaryTokens | keyof AccentTokens>> = {
  light: {
    background: '#FFFFFF',
    surface: '#F7F9FC',
    text: '#1A2B4C',
    textMuted: '#5B6B85',
    link: '#1F6FBF',
    success: '#157A44',
    warning: '#F5A524',
    warningText: '#8A5A00',
    error: '#C62828',
    border: '#D5DEEA',
    inputBorder: '#7D8DA8',
  },
  dark: {
    background: '#0F1726',
    surface: '#1A2436',
    text: '#E8EEF7',
    textMuted: '#9FB0C8',
    link: '#5AA8F0',
    success: '#4CC38A',
    warning: '#F5B942',
    warningText: '#F5B942',
    error: '#FF6B6B',
    border: '#2E3B52',
    inputBorder: '#6A7B9C',
  },
};

export const PRIMARY_PRESETS: Record<
  Exclude<PrimaryChoice, 'custom'>,
  Record<Mode, PrimaryTokens>
> = {
  skyBlue: {
    light: { primary: '#2B8AE2', primaryStrong: '#1F6FBF', onPrimary: '#FFFFFF' },
    dark: { primary: '#5AA8F0', primaryStrong: '#5AA8F0', onPrimary: '#0F1726' },
  },
  // Yellow always takes navy labels; links and focus rings stay blue/navy.
  sunshineYellow: {
    light: { primary: '#FFC83D', primaryStrong: '#FFC83D', onPrimary: '#1A2B4C' },
    dark: { primary: '#FFC83D', primaryStrong: '#FFC83D', onPrimary: '#0F1726' },
  },
};

export const ACCENT_PRESETS: Record<Exclude<AccentChoice, 'custom'>, Record<Mode, AccentTokens>> = {
  // Decision R4-A: CTA fill #D9363C with a white label; #FF5A5F for badges and tints.
  coral: {
    light: { accent: '#FF5A5F', accentStrong: '#D9363C', onAccent: '#FFFFFF' },
    dark: { accent: '#FF7A7E', accentStrong: '#FF7A7E', onAccent: '#0F1726' },
  },
  tangerine: {
    light: { accent: '#FF7A00', accentStrong: '#B85700', onAccent: '#FFFFFF' },
    dark: { accent: '#FF8F2E', accentStrong: '#FF8F2E', onAccent: '#0F1726' },
  },
};

/** Full theme for a preset combination. */
export function buildTheme(
  primaryChoice: Exclude<PrimaryChoice, 'custom'>,
  accentChoice: Exclude<AccentChoice, 'custom'>,
): Theme {
  const mode = (m: Mode): ThemeTokens => ({
    ...BASE[m],
    ...PRIMARY_PRESETS[primaryChoice][m],
    ...ACCENT_PRESETS[accentChoice][m],
  });
  return { primaryChoice, accentChoice, light: mode('light'), dark: mode('dark') };
}

/** Seeded default: Sky Blue + Coral (decision R5). */
export const DEFAULT_THEME: Theme = buildTheme('skyBlue', 'coral');

export interface ContrastWarning {
  mode: Mode;
  foreground: keyof ThemeTokens;
  background: keyof ThemeTokens;
  ratio: number;
  required: number;
}

const CHECKS: [keyof ThemeTokens, keyof ThemeTokens, number][] = [
  ['text', 'background', WCAG_AA.text],
  ['text', 'surface', WCAG_AA.text],
  ['textMuted', 'background', WCAG_AA.text],
  ['textMuted', 'surface', WCAG_AA.text],
  ['onPrimary', 'primaryStrong', WCAG_AA.text],
  ['onAccent', 'accentStrong', WCAG_AA.text],
  ['link', 'background', WCAG_AA.text],
  ['link', 'surface', WCAG_AA.text],
  ['success', 'background', WCAG_AA.text],
  ['warningText', 'background', WCAG_AA.text],
  ['error', 'background', WCAG_AA.text],
  ['inputBorder', 'surface', WCAG_AA.ui],
];

/**
 * Pairs that fail WCAG AA. The settings screen shows these as warnings;
 * saving is not blocked (docs/10 §1).
 */
export function themeContrastWarnings(theme: Theme): ContrastWarning[] {
  return (['light', 'dark'] as const).flatMap((mode) =>
    CHECKS.flatMap(([foreground, background, required]) => {
      const ratio = contrastRatio(theme[mode][foreground], theme[mode][background]);
      return ratio < required
        ? [{ mode, foreground, background, ratio: Math.round(ratio * 100) / 100, required }]
        : [];
    }),
  );
}
