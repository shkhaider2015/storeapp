import { HttpStatus, Injectable } from '@nestjs/common';
import { CartLimits, type CouponProblem, ErrorCode } from '@storeapp/shared';
import { DomainError } from '../../../core/http/domain-error';
import {
  type VariantOffer,
  VariantOffersService,
} from '../../catalog/services/variant-offers.service';
import { PricingService, type Quote } from '../../pricing/pricing.service';
import { ShippingFeesService } from '../../shipping/services/shipping-fees.service';
import { mergeCarts, type MergeNotice } from './cart-merge';
import { type CartContent, type CartStore } from './cart-store';
import { CustomerCartsStore } from './customer-carts.store';
import { GuestCartsStore } from './guest-carts.store';

/** Who is asking: the signed-in customer, and the cart id of this browser's cookie. */
export interface CartOwner {
  customerId: string | null;
  guestCartId: string | undefined;
}

export interface MergedLine extends MergeNotice {
  offer: VariantOffer | null;
}

export interface CartView {
  quote: Quote;
  /** Items worth this much ship free in every city; null when it depends or never. */
  freeShippingThreshold: number | null;
  /** Of the guest cart that this request added to the customer's cart. */
  merged: MergedLine[];
  /** What the cookie must hold now; null = no guest cart. */
  guestCartId: string | null;
}

interface OpenCart {
  store: CartStore<string>;
  id: string;
  content: CartContent;
  merged: MergeNotice[];
  guestCartId: string | null;
}

const PROBLEM_TEXT: Record<CouponProblem, string> = {
  COUPON_NOT_FOUND: 'This coupon code does not work',
  COUPON_NOT_STARTED: 'This coupon does not work yet',
  COUPON_EXPIRED: 'This coupon has expired',
  COUPON_USED_UP: 'This coupon has been used up',
  COUPON_ALREADY_USED: 'You have already used this coupon',
  COUPON_NOT_APPLICABLE: 'This coupon is not for the items in the cart',
  COUPON_MIN_ORDER: 'The items cost less than this coupon needs',
  COUPON_PAYMENT_METHOD: 'This coupon is for another payment method',
};

/**
 * The cart of a guest or a customer. It holds no prices and reserves no stock: every answer
 * is priced from the database (CLAUDE.md rule 8). The first request after signing in moves
 * the guest cart into the customer's, whichever way they signed in.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly guests: GuestCartsStore,
    private readonly customers: CustomerCartsStore,
    private readonly offers: VariantOffersService,
    private readonly pricing: PricingService,
    private readonly shipping: ShippingFeesService,
  ) {}

  async get(owner: CartOwner): Promise<CartView> {
    return this.view(await this.open(owner), owner);
  }

  /** Adds to what the cart already holds. */
  async add(owner: CartOwner, variantId: string, quantity: number): Promise<CartView> {
    const cart = await this.open(owner);
    const offer = await this.offerFor(variantId);
    await cart.store.changeQuantity(cart.id, variantId, (current, lineCount) => {
      if (!current && lineCount >= CartLimits.LINES_MAX) {
        throw new DomainError(ErrorCode.CART_FULL, 'The cart is full', HttpStatus.CONFLICT);
      }
      return checkedQuantity(offer, current + quantity);
    });
    return this.reload(cart, owner);
  }

  async setQuantity(owner: CartOwner, variantId: string, quantity: number): Promise<CartView> {
    const cart = await this.open(owner);
    const offer = await this.offerFor(variantId);
    await cart.store.changeQuantity(cart.id, variantId, (current) => {
      if (!current) throw notInCart();
      // Fewer is always allowed, even when that is still more than there is in stock.
      return quantity <= current ? quantity : checkedQuantity(offer, quantity);
    });
    return this.reload(cart, owner);
  }

  /** Taking out what is not there is fine: it may have been done on another device. */
  async remove(owner: CartOwner, variantId: string): Promise<CartView> {
    const cart = await this.open(owner);
    if (!cart.content.lines.some((l) => l.variantId === variantId)) return this.view(cart, owner);
    await cart.store.changeQuantity(cart.id, variantId, () => 0);
    return this.reload(cart, owner);
  }

  /** Replaces the coupon in the cart. One that cannot be used now is refused. */
  async applyCoupon(owner: CartOwner, code: string): Promise<CartView> {
    const cart = await this.open(owner);
    const view = await this.view(
      { ...cart, content: { ...cart.content, couponCode: code } },
      owner,
    );
    const { coupon, problem } = view.quote.coupon!;
    if (problem) {
      const minOrderValue = coupon?.minOrderValue;
      throw new DomainError(
        problem,
        PROBLEM_TEXT[problem],
        problem === ErrorCode.COUPON_NOT_FOUND ? HttpStatus.NOT_FOUND : HttpStatus.CONFLICT,
        problem === ErrorCode.COUPON_MIN_ORDER
          ? [{ field: 'minOrderValue', message: String(minOrderValue) }]
          : undefined,
      );
    }
    await cart.store.setCoupon(cart.id, coupon!.code);
    return view;
  }

  async removeCoupon(owner: CartOwner): Promise<CartView> {
    const cart = await this.open(owner);
    if (cart.content.couponCode === null) return this.view(cart, owner);
    await cart.store.setCoupon(cart.id, null);
    return this.reload(cart, owner);
  }

  /** What is about to be ordered. Call `clear` once it is. */
  async checkout(owner: CartOwner): Promise<CartContent & { clear: () => Promise<void> }> {
    const { store, id, content } = await this.open(owner);
    return { ...content, clear: () => store.clear(id) };
  }

  private async open({ customerId, guestCartId }: CartOwner): Promise<OpenCart> {
    const known = this.guests.isId(guestCartId) ? guestCartId : null;
    if (customerId) {
      const merged = known ? await this.merge(customerId, known) : [];
      const content = await this.customers.read(customerId);
      return { store: this.customers, id: customerId, content, merged, guestCartId: null };
    }
    const content = known ? await this.guests.read(known) : EMPTY;
    // An id nobody has a cart under is not taken over from the browser.
    const inUse = content.lines.length > 0 || content.couponCode !== null;
    const id = inUse ? known! : this.guests.newId();
    return { store: this.guests, id, content, merged: [], guestCartId: inUse ? id : null };
  }

  private async reload(cart: OpenCart, owner: CartOwner): Promise<CartView> {
    const content = await cart.store.read(cart.id);
    const guestCartId = cart.store === this.guests ? cart.id : null;
    return this.view({ ...cart, content, guestCartId }, owner);
  }

  private async view(cart: OpenCart, { customerId }: CartOwner): Promise<CartView> {
    const [quote, freeShippingThreshold, offers] = await Promise.all([
      this.pricing.quote({ ...cart.content, customerId }),
      this.shipping.commonFreeThreshold(),
      this.offers.find(cart.merged.map((m) => m.variantId)),
    ]);
    return {
      quote,
      freeShippingThreshold,
      merged: cart.merged.map((m) => ({ ...m, offer: offers.get(m.variantId) ?? null })),
      guestCartId: cart.guestCartId,
    };
  }

  private async offerFor(variantId: string): Promise<VariantOffer | null> {
    return (await this.offers.find([variantId])).get(variantId) ?? null;
  }

  /** Moves the guest cart into the customer's. Of two requests at once, one finds it. */
  private async merge(customerId: string, guestCartId: string): Promise<MergeNotice[]> {
    const guest = await this.guests.take(guestCartId);
    if (!guest.lines.length && !guest.couponCode) return [];
    let notices: MergeNotice[] = [];
    try {
      const offers = await this.offers.find(guest.lines.map((l) => l.variantId));
      const available = new Map(
        [...offers.values()].map((o) => [o.variantId, o.forSale ? o.stock : 0]),
      );
      await this.customers.edit(customerId, async (manager, cart, lines) => {
        const merged = mergeCarts(lines, guest.lines, available);
        notices = merged.notices;
        const held = new Map(lines.map((l) => [l.variantId, l.quantity]));
        for (const { variantId, quantity } of merged.lines) {
          if (held.get(variantId) === quantity) continue;
          await this.customers.setQuantity(manager, cart.id, variantId, quantity);
        }
        if (guest.couponCode && !cart.couponCode) {
          await manager.save(Object.assign(cart, { couponCode: guest.couponCode }));
        }
      });
    } catch (err) {
      await this.guests.restore(guestCartId, guest);
      throw err;
    }
    return notices;
  }
}

const EMPTY: CartContent = { lines: [], couponCode: null };

/** The quantity, if that many can be bought now. Never says how many there are. */
function checkedQuantity(offer: VariantOffer | null, quantity: number): number {
  if (!offer?.forSale) throw DomainError.notFound('This product is not available');
  if (quantity > CartLimits.LINE_QUANTITY_MAX) {
    throw DomainError.conflict(
      ErrorCode.QUANTITY_LIMIT_REACHED,
      `At most ${CartLimits.LINE_QUANTITY_MAX} of one item`,
    );
  }
  if (offer.stock < quantity) {
    throw DomainError.conflict(ErrorCode.INSUFFICIENT_STOCK, 'There are not that many in stock');
  }
  return quantity;
}

function notInCart(): DomainError {
  return DomainError.notFound('This item is not in the cart');
}
