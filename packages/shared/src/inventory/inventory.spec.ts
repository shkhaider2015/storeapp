import { StockLevel, stockLevel } from './inventory';

describe('stockLevel', () => {
  it.each([
    [0, null, 5, StockLevel.OUT],
    [5, null, 5, StockLevel.LOW],
    [6, null, 5, StockLevel.IN_STOCK],
    // The variant's own level wins, zero included.
    [6, 10, 5, StockLevel.LOW],
    [1, 0, 5, StockLevel.IN_STOCK],
    [0, 0, 0, StockLevel.OUT],
  ])('%i left, own level %s, store %i: %s', (stock, threshold, storeDefault, expected) => {
    expect(stockLevel(stock, threshold, storeDefault)).toBe(expected);
  });
});
