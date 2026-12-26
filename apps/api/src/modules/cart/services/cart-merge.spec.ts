import { CartLimits } from '@storeapp/shared';
import { type CartLine, mergeCarts } from './cart-merge';

const cart = (...lines: [string, number][]): CartLine[] =>
  lines.map(([variantId, quantity]) => ({ variantId, quantity }));
const stock = (entries: Record<string, number>) => new Map(Object.entries(entries));

describe('mergeCarts', () => {
  it.each<[string, CartLine[], CartLine[], Record<string, number>, CartLine[], string[]]>([
    ['two empty carts', [], [], {}, [], []],
    ['into an empty cart', [], cart(['a', 2]), { a: 9 }, cart(['a', 2]), []],
    ['an empty guest cart', cart(['a', 2]), [], {}, cart(['a', 2]), []],
    ['different items', cart(['a', 1]), cart(['b', 2]), { b: 5 }, cart(['a', 1], ['b', 2]), []],
    ['the same item', cart(['a', 1]), cart(['a', 2]), { a: 5 }, cart(['a', 3]), []],
    ['up to the stock', cart(['a', 1]), cart(['a', 4]), { a: 3 }, cart(['a', 3]), ['a REDUCED']],
    [
      'up to the limit per item',
      cart(['a', 6]),
      cart(['a', 6]),
      { a: 99 },
      cart(['a', 10]),
      ['a REDUCED'],
    ],
    [
      'a sold-out item',
      [],
      cart(['a', 1], ['b', 1]),
      { a: 0, b: 1 },
      cart(['b', 1]),
      ['a REMOVED'],
    ],
    ['an item no longer sold', [], cart(['a', 1]), {}, [], ['a REMOVED']],
    // Signing in never takes away from the account's cart.
    [
      'a sold-out item the account has too',
      cart(['a', 2]),
      cart(['a', 1]),
      { a: 0 },
      cart(['a', 2]),
      ['a REDUCED'],
    ],
    [
      'more in the account than in stock',
      cart(['a', 5]),
      cart(['a', 1]),
      { a: 3 },
      cart(['a', 5]),
      ['a REDUCED'],
    ],
  ])('%s', (_name, account, guest, available, lines, notices) => {
    const result = mergeCarts(account, guest, stock(available));
    expect(result.lines).toEqual(lines);
    expect(result.notices.map((n) => `${n.variantId} ${n.notice}`)).toEqual(notices);
  });

  it('leaves out new items once the cart is full, but still adds to its own', () => {
    const full = Array.from({ length: CartLimits.LINES_MAX }, (_, i) => ({
      variantId: `v${i}`,
      quantity: 1,
    }));
    const result = mergeCarts(full, cart(['new', 1], ['v0', 1]), stock({ new: 5, v0: 5 }));
    expect(result.lines).toHaveLength(CartLimits.LINES_MAX);
    expect(result.lines[0]).toEqual({ variantId: 'v0', quantity: 2 });
    expect(result.notices).toEqual([{ variantId: 'new', notice: 'REMOVED' }]);
  });

  it('does not change its input', () => {
    const account = cart(['a', 1]);
    mergeCarts(account, cart(['a', 1]), stock({ a: 5 }));
    expect(account).toEqual(cart(['a', 1]));
  });
});
