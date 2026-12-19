import { DEFAULT_LOCALE, isLocale, LOCALE_DIRECTION, LOCALES } from './locales';

describe('locales', () => {
  it('supports English and Urdu, English by default', () => {
    expect(LOCALES).toEqual(['en', 'ur']);
    expect(DEFAULT_LOCALE).toBe('en');
  });

  it('renders Urdu right-to-left', () => {
    expect(LOCALE_DIRECTION.ur).toBe('rtl');
    expect(LOCALE_DIRECTION.en).toBe('ltr');
  });

  it('recognises only supported locales', () => {
    expect(isLocale('ur')).toBe(true);
    expect(isLocale('ar')).toBe(false);
  });
});
