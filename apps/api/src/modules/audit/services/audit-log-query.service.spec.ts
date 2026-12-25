import { ErrorCode } from '@storeapp/shared';
import { csvLine, decodeCursor, encodeCursor } from './audit-log-query.service';

describe('audit cursor', () => {
  const cursor = { t: '2026-12-25 10:15:30.123456+00', id: '1042' };

  it('round-trips', () => {
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each([
    ['not base64 JSON', 'nonsense'],
    ['a bad time', encodeCursor({ t: "1'; DROP TABLE audit_logs; --", id: '1' })],
    ['a bad id', encodeCursor({ t: cursor.t, id: '1 OR 1=1' })],
    ['missing fields', Buffer.from('{"t":"2026-12-25"}').toString('base64url')],
  ])('rejects %s with VALIDATION_FAILED', (_, value) => {
    expect(() => decodeCursor(value)).toThrow(
      expect.objectContaining({ code: ErrorCode.VALIDATION_FAILED }),
    );
  });
});

describe('csvLine', () => {
  it('joins cells, leaves empty cells for null and ends with CRLF', () => {
    expect(csvLine(['a', 1, null, undefined, 'b'])).toBe('a,1,,,b\r\n');
  });

  it('quotes commas, quotes and line breaks', () => {
    expect(csvLine(['a,b', 'say "hi"', 'two\nlines'])).toBe('"a,b","say ""hi""","two\nlines"\r\n');
  });

  it.each(['=1+1', '+1', '-1', '@SUM(A1)', '\tx', '\rx'])(
    'prefixes %j so a spreadsheet does not run it',
    (value) => {
      expect(csvLine([value]).startsWith("'") || csvLine([value]).startsWith(`"'`)).toBe(true);
    },
  );

  it('keeps ordinary text unchanged', () => {
    expect(csvLine(['store_settings.update', 'Ayesha'])).toBe('store_settings.update,Ayesha\r\n');
  });
});
