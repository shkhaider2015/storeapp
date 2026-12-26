import { progressOf, scanLine } from './scan';

const line = (sku: string, checked: number, expected: number, barcode: string | null = null) => ({
  itemId: sku,
  sku,
  barcode,
  quantityChecked: checked,
  quantityExpected: expected,
});

describe('scanLine', () => {
  const lines = [line('SHIRT-M', 1, 2, '8961234'), line('OUD-50', 0, 1)];

  it('ticks one unit of the line with the SKU or barcode', () => {
    expect(scanLine(lines, '8961234')).toEqual({
      kind: 'tick',
      line: lines[0],
      quantityChecked: 2,
    });
    expect(scanLine(lines, ' oud-50 ')).toMatchObject({ kind: 'tick', quantityChecked: 1 });
  });

  it('says when a line is full, and when the code is not in the order', () => {
    expect(scanLine([line('A', 2, 2)], 'A')).toMatchObject({ kind: 'full' });
    expect(scanLine(lines, 'OTHER')).toEqual({ kind: 'unknown' });
    expect(scanLine(lines, '  ')).toEqual({ kind: 'unknown' });
  });

  it('goes on with the next line of the same product', () => {
    const twice = [line('A', 1, 1), { ...line('A', 0, 1), itemId: 'second' }];
    expect(scanLine(twice, 'A')).toMatchObject({ kind: 'tick', line: { itemId: 'second' } });
  });

  it('adds up the units', () => {
    expect(progressOf(lines)).toEqual({ checked: 1, expected: 3 });
  });
});
