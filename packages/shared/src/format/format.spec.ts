import {
  businessDayStart,
  businessToday,
  formatDateTime,
  formatMoney,
  formatNumber,
  paisaToRupeeInput,
  parseRupeeInput,
} from './index';

describe('formatMoney', () => {
  it.each([
    [125_000, 'en', 'Rs 1,250'],
    [125_000, 'ur', '1,250 روپے'],
    [125_050, 'en', 'Rs 1,250.50'],
    [5, 'en', 'Rs 0.05'],
    [0, 'en', 'Rs 0'],
    [-25_000, 'en', '-Rs 250'],
    [-25_000, 'ur', '-250 روپے'],
    [1_234_567_800, 'ur', '12,345,678 روپے'],
  ] as const)('%d paisa in %s → %s', (paisa, locale, expected) => {
    expect(formatMoney(paisa, locale)).toBe(expected);
  });

  it('uses Western digits only', () => {
    expect(formatMoney(9_876_543_21, 'ur')).toMatch(/^[0-9,.]+ روپے$/);
  });

  it('refuses fractional paisa', () => {
    expect(() => formatMoney(10.5, 'en')).toThrow(RangeError);
  });
});

describe('formatNumber', () => {
  it('groups with Western digits in both languages', () => {
    expect(formatNumber(1_250_000, 'en')).toBe('1,250,000');
    expect(formatNumber(1_250_000, 'ur')).toBe('1,250,000');
  });
});

describe('rupee inputs', () => {
  it.each([
    ['1250', 125_000],
    ['1,250.5', 125_050],
    ['0.05', 5],
    [' 12.34 ', 1_234],
    ['0', 0],
  ])('parses %j as %d paisa', (text, paisa) => {
    expect(parseRupeeInput(text)).toBe(paisa);
  });

  it.each(['', 'abc', '1.234', '-5', '1e3', '12.', '.5'])('rejects %j', (text) => {
    expect(parseRupeeInput(text)).toBeNull();
  });

  it.each([
    [125_000, '1250'],
    [125_050, '1250.50'],
    [5, '0.05'],
    [-5, '-0.05'],
  ])('shows %d paisa as %j', (paisa, text) => {
    expect(paisaToRupeeInput(paisa)).toBe(text);
  });

  it('round-trips without floating point drift', () => {
    for (const paisa of [1, 10, 99, 100, 101, 1_999, 123_456_789]) {
      expect(parseRupeeInput(paisaToRupeeInput(paisa))).toBe(paisa);
    }
  });
});

describe('formatDateTime', () => {
  // 19:30 UTC on 31 Dec is already 1 Jan in Karachi (UTC+5).
  const instant = '2026-12-31T19:30:00Z';

  it('shows Karachi time, not the machine zone', () => {
    expect(formatDateTime(instant, 'en', 'date')).toBe('1 Jan 2027');
    expect(formatDateTime(instant, 'en')).toMatch(/1 Jan 2027.*12:30/);
  });

  it('shows the time alone', () => {
    expect(formatDateTime(instant, 'en', 'time')).toMatch(/^12:30\sam$/i);
    expect(formatDateTime(instant, 'ur', 'time')).toMatch(/12:30/);
  });

  it('uses Urdu month names with Western digits', () => {
    const text = formatDateTime(instant, 'ur', 'date');
    expect(text).toContain('2027');
    expect(text).toMatch(/جنوری/);
    expect(text).not.toMatch(/[۰-۹]/);
  });

  it('rejects invalid dates', () => {
    expect(() => formatDateTime('not a date', 'en')).toThrow(RangeError);
  });
});

describe('businessDayStart', () => {
  it('is Karachi midnight in UTC (UTC+5)', () => {
    expect(businessDayStart('2026-12-25')).toBe('2026-12-24T19:00:00.000Z');
  });

  it('moves by whole days for exclusive "to" bounds, across months and years', () => {
    expect(businessDayStart('2026-12-31', 1)).toBe('2026-12-31T19:00:00.000Z');
    expect(businessDayStart('2027-03-01', -1)).toBe('2027-02-27T19:00:00.000Z');
  });

  it('rejects anything but YYYY-MM-DD', () => {
    expect(() => businessDayStart('25/12/2026')).toThrow(RangeError);
    expect(() => businessDayStart('2026-12-25T00:00')).toThrow(RangeError);
  });
});

describe('businessToday', () => {
  it('uses the Karachi date, not UTC', () => {
    expect(businessToday(new Date('2026-12-24T19:30:00Z'))).toBe('2026-12-25');
    expect(businessToday(new Date('2026-12-24T18:59:59Z'))).toBe('2026-12-24');
  });
});
