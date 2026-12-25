import { auditDiff } from './audit';

describe('auditDiff', () => {
  it('lists only changed fields', () => {
    expect(auditDiff({ a: 1, b: 'x', c: true }, { a: 2, b: 'x', c: true })).toEqual({
      a: { before: 1, after: 2 },
    });
  });

  it('handles creation and deletion', () => {
    expect(auditDiff(null, { a: 1 })).toEqual({ a: { before: null, after: 1 } });
    expect(auditDiff({ a: 1 }, null)).toEqual({ a: { before: 1, after: null } });
  });

  it('compares nested objects and dates by value', () => {
    const d = new Date('2026-12-19T00:00:00Z');
    expect(auditDiff({ t: { x: 1 }, d }, { t: { x: 1 }, d: new Date(d) })).toEqual({});
    expect(auditDiff({ t: { x: 1 } }, { t: { x: 2 } })).toEqual({
      t: { before: { x: 1 }, after: { x: 2 } },
    });
  });

  it('records that a sensitive field changed without its values', () => {
    expect(auditDiff({ passwordHash: 'old' }, { passwordHash: 'new' })).toEqual({
      passwordHash: '[REDACTED]',
    });
  });

  it('redacts sensitive keys nested inside changed values', () => {
    expect(auditDiff({ cfg: { apiKey: 'a', n: 1 } }, { cfg: { apiKey: 'b', n: 2 } })).toEqual({
      cfg: { before: { apiKey: '[REDACTED]', n: 1 }, after: { apiKey: '[REDACTED]', n: 2 } },
    });
  });
});
