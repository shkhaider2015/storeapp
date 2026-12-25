import { DEFAULT_THEME } from '@storeapp/shared';
import { alpha, hexToRgb, mix } from './color';

// Colours come from the default theme: the lint rule keeps hex literals out of web code.
const { text, background, primary } = DEFAULT_THEME.light;

describe('colour maths', () => {
  it('parses #rrggbb in either case', () => {
    const rgb = hexToRgb(primary);
    expect(hexToRgb(primary.toUpperCase())).toEqual(rgb);
    expect([rgb.r, rgb.g, rgb.b].every((c) => Number.isInteger(c) && c >= 0 && c <= 255)).toBe(
      true,
    );
    expect(`#${[rgb.r, rgb.g, rgb.b].map((c) => c.toString(16).padStart(2, '0')).join('')}`).toBe(
      primary.toLowerCase(),
    );
  });

  it('rejects anything that is not #rrggbb', () => {
    for (const bad of [
      primary.slice(0, 4),
      'red',
      `${primary.slice(0, 6)}g`,
      primary.slice(1),
      `${primary}ff`,
    ]) {
      expect(() => hexToRgb(bad)).toThrow('Not a #rrggbb colour');
    }
  });

  it('mixes by amount, rounding to whole channels', () => {
    expect(mix(background, text, 0)).toBe(background.toLowerCase());
    expect(mix(background, text, 1)).toBe(text.toLowerCase());
    const a = hexToRgb(background);
    const b = hexToRgb(text);
    const quarter = hexToRgb(mix(background, text, 0.25));
    expect(quarter).toEqual({
      r: Math.round(a.r + (b.r - a.r) * 0.25),
      g: Math.round(a.g + (b.g - a.g) * 0.25),
      b: Math.round(a.b + (b.b - a.b) * 0.25),
    });
  });

  it('writes an rgb() with a percentage alpha for shadows', () => {
    const { r, g, b } = hexToRgb(text);
    expect(alpha(text, 0.12)).toBe(`rgb(${r} ${g} ${b} / 12%)`);
    expect(alpha(text, 0.065)).toBe(`rgb(${r} ${g} ${b} / 6.5%)`);
  });
});
