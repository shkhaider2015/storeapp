import { CodProblem } from '@storeapp/shared';
import { codProblem } from './cod-rules';

describe('codProblem', () => {
  const settings = { codEnabled: true, codMaxOrderValue: 1_000_000 };

  it.each([
    ['allowed', settings, 1_000_000, false, null],
    ['over the limit', settings, 1_000_001, false, CodProblem.OVER_MAX_VALUE],
    ['no limit', { ...settings, codMaxOrderValue: null }, 9_000_000, false, null],
    ['a blocked phone', settings, 100, true, CodProblem.NOT_AVAILABLE],
    ['switched off', { ...settings, codEnabled: false }, 100, true, CodProblem.DISABLED],
  ])('%s', (_name, given, amount, blocked, expected) => {
    expect(codProblem(given, { amount, blocked })).toBe(expected);
  });
});
