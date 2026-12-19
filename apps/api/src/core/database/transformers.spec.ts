import { bigintNumber } from './transformers';

describe('bigintNumber', () => {
  it('reads pg bigint strings as numbers', () => {
    expect(bigintNumber.from('125000')).toBe(125_000);
    expect(bigintNumber.from('0')).toBe(0);
    expect(bigintNumber.from(null)).toBeNull();
  });

  it('refuses values that would lose precision', () => {
    expect(() => bigintNumber.from('9007199254740993')).toThrow(/safe range/);
  });

  it('writes numbers unchanged', () => {
    expect(bigintNumber.to(25_000)).toBe(25_000);
    expect(bigintNumber.to(null)).toBeNull();
  });
});
