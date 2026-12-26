import { CartLimits, CartMergeNotice } from '@storeapp/shared';

export interface CartLine {
  variantId: string;
  quantity: number;
}

export interface MergeNotice {
  variantId: string;
  notice: CartMergeNotice;
}

export interface MergeResult {
  /** The account's lines first, then the new ones in the guest's order. */
  lines: CartLine[];
  notices: MergeNotice[];
}

/**
 * Adds a guest's cart to the cart of the account they signed in to (docs/02-data-model.md
 * §8). Quantities of a variant are added up, at most what is in stock and the limit per
 * line; what cannot be bought is left out with a notice. Signing in never takes away from
 * what the account's cart already held.
 *
 * @param available units of each variant that can be bought now; absent = none
 */
export function mergeCarts(
  account: readonly CartLine[],
  guest: readonly CartLine[],
  available: ReadonlyMap<string, number>,
): MergeResult {
  const quantities = new Map(account.map((line) => [line.variantId, line.quantity]));
  const notices: MergeNotice[] = [];
  for (const { variantId, quantity } of guest) {
    const held = quantities.get(variantId) ?? 0;
    const wanted = held + quantity;
    const limit = Math.min(available.get(variantId) ?? 0, CartLimits.LINE_QUANTITY_MAX);
    const next = Math.max(held, Math.min(wanted, limit));
    const fits = held > 0 || quantities.size < CartLimits.LINES_MAX;
    if (next === 0 || !fits) {
      notices.push({ variantId, notice: CartMergeNotice.REMOVED });
      continue;
    }
    if (next < wanted) notices.push({ variantId, notice: CartMergeNotice.REDUCED });
    quantities.set(variantId, next);
  }
  return {
    lines: [...quantities].map(([variantId, quantity]) => ({ variantId, quantity })),
    notices,
  };
}
