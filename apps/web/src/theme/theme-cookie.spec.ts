import { parseThemeMode, themeCookieString } from './theme-cookie';

describe('theme cookie', () => {
  it('reads only "dark" as dark; anything else is the light default', () => {
    expect(parseThemeMode('dark')).toBe('dark');
    for (const value of ['light', undefined, '', 'DARK', 'dark;', 'blue']) {
      expect(parseThemeMode(value)).toBe('light');
    }
  });

  it('lasts a year on every path, Secure only over HTTPS', () => {
    expect(themeCookieString('dark', false)).toBe(
      'theme=dark; Path=/; Max-Age=31536000; SameSite=Lax',
    );
    expect(themeCookieString('light', true)).toBe(
      'theme=light; Path=/; Max-Age=31536000; SameSite=Lax; Secure',
    );
  });
});
