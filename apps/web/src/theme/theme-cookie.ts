import { type ThemeMode } from './css-vars';

/** Light or dark, chosen by the person and read by the server for the first paint. */
export const THEME_COOKIE = 'theme';
export const DEFAULT_THEME_MODE: ThemeMode = 'light';
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export function parseThemeMode(value: string | undefined): ThemeMode {
  return value === 'dark' ? 'dark' : DEFAULT_THEME_MODE;
}

/** `document.cookie` value that remembers the mode for a year on every path. */
export function themeCookieString(mode: ThemeMode, secure: boolean): string {
  return `${THEME_COOKIE}=${mode}; Path=/; Max-Age=${ONE_YEAR_SECONDS}; SameSite=Lax${secure ? '; Secure' : ''}`;
}
