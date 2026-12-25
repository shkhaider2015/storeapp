import { uuidv7 } from './uuid';

describe('uuidv7', () => {
  it('formats a version 7, variant 10 UUID', () => {
    expect(uuidv7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('encodes the timestamp in the first 48 bits', () => {
    const ms = Date.UTC(2026, 11, 25, 10, 30);
    const id = uuidv7(ms);
    expect(parseInt(id.replace(/-/g, '').slice(0, 12), 16)).toBe(ms);
  });

  it('sorts by creation time and does not repeat', () => {
    const earlier = uuidv7(1_000);
    const later = uuidv7(2_000);
    expect(earlier < later).toBe(true);
    const many = new Set(Array.from({ length: 1000 }, () => uuidv7(5_000)));
    expect(many.size).toBe(1000);
  });
});
