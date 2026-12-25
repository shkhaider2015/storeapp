import { type Locale } from '../constants/locales';
import { BUSINESS_TZ } from '../constants/timezone';
import { intlLocale } from './money';

export type DateStyle = 'date' | 'dateTime' | 'dateTimeSeconds';

const OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  dateTime: { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
  dateTimeSeconds: {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  },
};

/**
 * Formats an instant for display in Asia/Karachi (CLAUDE.md rule 4), Gregorian, with
 * Western digits and Urdu month names on Urdu pages.
 */
export function formatDateTime(
  value: Date | string,
  locale: Locale,
  style: DateStyle = 'dateTime',
): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid date: ${String(value)}`);
  return new Intl.DateTimeFormat(intlLocale(locale), {
    ...OPTIONS[style],
    timeZone: BUSINESS_TZ,
  }).format(date);
}

const BUSINESS_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Minutes BUSINESS_TZ is ahead of UTC at an instant (read from Intl, so rule changes apply). */
function businessOffsetMinutes(utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TZ,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const local = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return (local - utcMs) / 60_000;
}

/**
 * The instant a business day (`YYYY-MM-DD` in Asia/Karachi) starts, as an ISO string.
 * `offsetDays` moves the day first: `businessDayStart(day, 1)` is the end of `day`
 * (exclusive), for "to" filters.
 */
export function businessDayStart(day: string, offsetDays = 0): string {
  const match = BUSINESS_DAY.exec(day);
  if (!match) throw new RangeError(`Invalid business day: ${day}`);
  const midnightUtc = Date.UTC(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + offsetDays,
  );
  if (Number.isNaN(midnightUtc)) throw new RangeError(`Invalid business day: ${day}`);
  // The offset at local midnight; checked twice in case midnight itself crosses a change.
  const first = midnightUtc - businessOffsetMinutes(midnightUtc) * 60_000;
  const instant = midnightUtc - businessOffsetMinutes(first) * 60_000;
  return new Date(instant).toISOString();
}

/** Today's date in Asia/Karachi as `YYYY-MM-DD`. */
export function businessToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}
