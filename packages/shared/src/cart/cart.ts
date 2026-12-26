/** Carts (docs/02-data-model.md §8). */
export const CartLimits = {
  /** Units of one variant. */
  LINE_QUANTITY_MAX: 10,
  /** Different variants in one cart. */
  LINES_MAX: 50,
  /** A guest cart expires this long after it was last used. */
  GUEST_TTL_DAYS: 30,
} as const;

/** Why a cart line cannot be ordered as it is. */
export const CartLineProblem = {
  /** No longer sold. */
  UNAVAILABLE: 'UNAVAILABLE',
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  /** Some are left, but fewer than the quantity. */
  NOT_ENOUGH_STOCK: 'NOT_ENOUGH_STOCK',
} as const;
export type CartLineProblem = (typeof CartLineProblem)[keyof typeof CartLineProblem];

/** What happened to a guest's line that could not be added in full to their account's cart. */
export const CartMergeNotice = {
  REMOVED: 'REMOVED',
  REDUCED: 'REDUCED',
} as const;
export type CartMergeNotice = (typeof CartMergeNotice)[keyof typeof CartMergeNotice];
