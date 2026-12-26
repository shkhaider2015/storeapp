import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, type EntityManager } from 'typeorm';
import { uuidv7 } from '../../../core/database/uuid';
import { CartItem } from '../entities/cart-item.entity';
import { Cart } from '../entities/cart.entity';
import { type CartLine } from './cart-merge';
import { type CartContent, type CartStore, type ChangeQuantity } from './cart-store';

/** Carts of signed-in customers, by customer id. */
@Injectable()
export class CustomerCartsStore implements CartStore<string> {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async read(customerId: string): Promise<CartContent> {
    const { manager } = this.dataSource;
    const cart = await manager.findOneBy(Cart, { customerId });
    return cart
      ? { lines: await this.lines(manager, cart.id), couponCode: cart.couponCode }
      : { lines: [], couponCode: null };
  }

  changeQuantity(customerId: string, variantId: string, change: ChangeQuantity): Promise<void> {
    return this.edit(customerId, async (manager, cart, lines) => {
      const current = lines.find((l) => l.variantId === variantId)?.quantity ?? 0;
      const quantity = change(current, lines.length);
      await this.setQuantity(manager, cart.id, variantId, quantity);
    });
  }

  setCoupon(customerId: string, code: string | null): Promise<void> {
    return this.edit(customerId, async (manager, cart) => {
      await manager.save(Object.assign(cart, { couponCode: code }));
    });
  }

  clear(customerId: string): Promise<void> {
    return this.edit(customerId, async (manager, cart) => {
      await manager.delete(CartItem, { cartId: cart.id });
      await manager.save(Object.assign(cart, { couponCode: null }));
    });
  }

  /** Runs `work` with the cart locked (and created when missing). */
  edit(
    customerId: string,
    work: (manager: EntityManager, cart: Cart, lines: CartLine[]) => Promise<void>,
  ): Promise<void> {
    return this.dataSource.transaction(async (manager) => {
      await manager
        .createQueryBuilder()
        .insert()
        .into(Cart)
        .values({ id: uuidv7(), customerId, couponCode: null })
        .orIgnore()
        .execute();
      const cart = await manager.findOneOrFail(Cart, {
        where: { customerId },
        lock: { mode: 'pessimistic_write' },
      });
      await work(manager, cart, await this.lines(manager, cart.id));
      await manager.update(Cart, { id: cart.id }, { updatedAt: new Date() });
    });
  }

  /** 0 takes the line out. A new line goes last. */
  async setQuantity(
    manager: EntityManager,
    cartId: string,
    variantId: string,
    quantity: number,
  ): Promise<void> {
    if (!quantity) {
      await manager.delete(CartItem, { cartId, variantId });
      return;
    }
    // clock_timestamp(): lines added in one transaction keep their order.
    await manager.query(
      `INSERT INTO cart_items (cart_id, variant_id, quantity, added_at)
       VALUES ($1, $2, $3, clock_timestamp())
       ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = EXCLUDED.quantity`,
      [cartId, variantId, quantity],
    );
  }

  private async lines(manager: EntityManager, cartId: string): Promise<CartLine[]> {
    const items = await manager.find(CartItem, {
      where: { cartId },
      order: { addedAt: 'ASC', variantId: 'ASC' },
    });
    return items.map(({ variantId, quantity }) => ({ variantId, quantity }));
  }
}
