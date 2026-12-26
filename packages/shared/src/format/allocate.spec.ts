import {
  allocate,
  bpsToPercentInput,
  businessDateTimeToIso,
  isoToBusinessDateTime,
  parsePercentInput,
  percentageOf,
} from './index';

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe('percentageOf', () => {
  it.each([
    [10_000, 1000, 1000],
    [9_999, 1000, 999],
    [1, 9_999, 0],
    [3_333, 3_333, 1110],
    [10_000, 10_000, 10_000],
    [0, 5000, 0],
    // 0.1 % steps of an amount whose product is past the safe integers.
    [9_000_000_000_000_000, 1, 900_000_000_000],
  ])('%d paisa at %d bps is %d', (amount, bps, expected) => {
    expect(percentageOf(amount, bps)).toBe(expected);
  });
});

describe('allocate', () => {
  it.each([
    ['in proportion', 100, [300, 700], [30, 70]],
    ['the last paisa to the largest remainder', 100, [1, 2], [33, 67]],
    ['equal remainders to the earlier lines', 100, [1, 1, 1], [34, 33, 33]],
    ['two left over', 101, [1, 1, 1], [34, 34, 33]],
    ['nothing to a line without weight', 50, [0, 10], [0, 50]],
    ['nothing at all', 0, [10, 20], [0, 0]],
    ['nothing over nothing', 0, [0, 0], [0, 0]],
    ['one line', 999, [5], [999]],
    ['no lines', 0, [], []],
    ['all of it', 30, [10, 20], [10, 20]],
  ])('gives %s', (_name, amount, weights, expected) => {
    expect(allocate(amount, weights)).toEqual(expected);
  });

  it('always adds up, and never gives a line more than its weight', () => {
    // A fixed sequence, so a failure can be repeated.
    let seed = 42;
    const next = (max: number) => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed % max;
    };
    for (let run = 0; run < 500; run += 1) {
      const weights = Array.from({ length: 1 + next(12) }, () => next(5_000_000));
      const amount = next(sum(weights) + 1);
      const shares = allocate(amount, weights);
      expect(sum(shares)).toBe(amount);
      shares.forEach((share, i) => expect(share).toBeLessThanOrEqual(weights[i]!));
    }
  });

  it('stays exact with very large amounts', () => {
    const weights = [4_000_000_000_000_001, 4_000_000_000_000_002];
    const shares = allocate(8_000_000_000_000_001, weights);
    expect(sum(shares)).toBe(8_000_000_000_000_001);
  });

  it('refuses fractions, negative amounts and splitting over nothing', () => {
    expect(() => allocate(1.5, [1])).toThrow(RangeError);
    expect(() => allocate(-1, [1])).toThrow(RangeError);
    expect(() => allocate(1, [0])).toThrow(RangeError);
  });
});

describe('percent inputs', () => {
  it('reads and shows at most two decimals', () => {
    expect(parsePercentInput('12.5')).toBe(1250);
    expect(parsePercentInput('0.01')).toBe(1);
    expect(parsePercentInput('1.234')).toBeNull();
    expect(bpsToPercentInput(1250)).toBe('12.50');
    expect(bpsToPercentInput(1000)).toBe('10');
  });
});

describe('business date and time', () => {
  it('reads wall-clock time in Asia/Karachi', () => {
    expect(businessDateTimeToIso('2026-12-26T00:00')).toBe('2026-12-25T19:00:00.000Z');
    expect(isoToBusinessDateTime('2026-12-25T19:00:00.000Z')).toBe('2026-12-26T00:00');
  });

  it.each(['', '2026-12-26', '2026-13-01T00:00', '2026-12-26T25:00'])('refuses %j', (text) => {
    expect(() => businessDateTimeToIso(text)).toThrow(RangeError);
  });
});
