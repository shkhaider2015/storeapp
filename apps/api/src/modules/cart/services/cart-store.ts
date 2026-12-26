import { type CartLine } from './cart-merge';

export interface CartContent {
  /** In the order they were added. */
  lines: CartLine[];
  couponCode: string | null;
}

/**
 * The new quantity of a line, from its current one (0 = not in the cart) and the number of
 * lines; 0 takes it out. Runs while nobody else can change the cart, or again if somebody
 * did; it throws to leave the cart as it is.
 */
export type ChangeQuantity = (current: number, lineCount: number) => number;

/** Where a cart is kept: Redis for guests, PostgreSQL for customers. `Id` names its owner. */
export interface CartStore<Id> {
  read(id: Id): Promise<CartContent>;
  changeQuantity(id: Id, variantId: string, change: ChangeQuantity): Promise<void>;
  setCoupon(id: Id, code: string | null): Promise<void>;
  /** Takes everything out, the coupon too. */
  clear(id: Id): Promise<void>;
}
