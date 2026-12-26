import { matchesScan } from '@storeapp/shared';

/** What a scan needs to know of a line of the checklist. */
export interface ScanLine {
  itemId: string | null;
  sku: string;
  barcode: string | null;
  quantityExpected: number;
  quantityChecked: number;
}

export type ScanResult<L extends ScanLine> =
  /** One more unit of `line` is in hand. */
  | { kind: 'tick'; line: L; quantityChecked: number }
  /** All of them were ticked already. */
  | { kind: 'full'; line: L }
  | { kind: 'unknown' };

/** One scan is one unit. The same product on two lines fills the first one, then the next. */
export function scanLine<L extends ScanLine>(lines: readonly L[], code: string): ScanResult<L> {
  const found = lines.filter((line) => matchesScan(code, line));
  if (!found.length) return { kind: 'unknown' };
  const line = found.find((l) => l.quantityChecked < l.quantityExpected);
  return line
    ? { kind: 'tick', line, quantityChecked: line.quantityChecked + 1 }
    : { kind: 'full', line: found[0]! };
}

/** Units ticked of units expected, over all lines. */
export function progressOf(lines: readonly ScanLine[]): { checked: number; expected: number } {
  return lines.reduce(
    (sum, line) => ({
      checked: sum.checked + line.quantityChecked,
      expected: sum.expected + line.quantityExpected,
    }),
    { checked: 0, expected: 0 },
  );
}
