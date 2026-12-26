import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  InventoryLimits,
  InventoryMovementType,
  type InventoryReferenceType,
  type ManualMovementType,
} from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { AuditService } from '../../../core/audit/audit.service';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { AvailabilityChangedEvent } from '../events/inventory.events';

export interface StockChange {
  variantId: string;
  /** Negative = out. */
  delta: number;
}

export interface StockChangeReason {
  type: InventoryMovementType;
  actor: Actor;
  reason?: string;
  reference?: { type: InventoryReferenceType; id: string };
}

export interface AdjustStockInput {
  variantId: string;
  delta: number;
  type: ManualMovementType;
  reason: string;
}

/**
 * The only writer of `product_variants.stock` (CLAUDE.md rule 5). Every change is a
 * conditional update that cannot go below zero plus a ledger row, in the caller's
 * transaction.
 *
 * Lock order everywhere: variants by id, then products by id. Two orders with the same
 * lines, or an order and a product edit, wait for each other instead of deadlocking.
 */
@Injectable()
export class InventoryService {
  constructor(
    private readonly tx: TransactionService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Applies all changes or, by throwing, none. Several changes to one variant count as
   * one. Returns the new stock per variant.
   */
  async change(
    tx: Tx,
    changes: readonly StockChange[],
    why: StockChangeReason,
  ): Promise<Map<string, number>> {
    const { manager } = tx;
    const totals = new Map<string, number>();
    for (const { variantId, delta } of changes) {
      if (!Number.isSafeInteger(delta)) throw new RangeError(`Not a whole quantity: ${delta}`);
      totals.set(variantId, (totals.get(variantId) ?? 0) + delta);
    }
    const stocks = new Map<string, number>();
    const availabilityChanged = new Set<string>();
    for (const variantId of [...totals.keys()].sort()) {
      const delta = totals.get(variantId)!;
      if (delta === 0) continue;
      const { stock, productId } = await this.apply(manager, variantId, delta);
      await manager.query(
        `INSERT INTO inventory_movements
           (variant_id, type, quantity_delta, stock_after, reason, reference_type, reference_id,
            actor_type, actor_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          variantId,
          why.type,
          delta,
          stock,
          why.reason ?? null,
          why.reference?.type ?? null,
          why.reference?.id ?? null,
          why.actor.type,
          why.actor.id ?? null,
        ],
      );
      stocks.set(variantId, stock);
      if (stock === 0 || stock === delta) availabilityChanged.add(productId);
    }
    if (availabilityChanged.size) {
      const productIds = [...availabilityChanged];
      await this.refreshHasStock(manager, productIds);
      tx.publishAfterCommit(new AvailabilityChangedEvent(productIds));
    }
    return stocks;
  }

  /** Holds the variants, by id, until the transaction ends. Returns the stock of each. */
  async lock(manager: EntityManager, variantIds: readonly string[]): Promise<Map<string, number>> {
    const rows = (await manager.query(
      `SELECT id, stock FROM product_variants WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [variantIds],
    )) as { id: string; stock: number }[];
    return new Map(rows.map((row) => [row.id, row.stock]));
  }

  /** A correction or write-off posted by staff. Returns the new stock. */
  adjust(input: AdjustStockInput, actor: Actor): Promise<number> {
    const { variantId, delta, type, reason } = input;
    if (type === InventoryMovementType.DAMAGED_WRITE_OFF && delta > 0) {
      throw DomainError.invalidField('delta', 'max', 'A write-off removes stock');
    }
    return this.tx.run(async (tx) => {
      const { manager } = tx;
      const [variant] = (await manager.query(
        `SELECT 1 FROM product_variants WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [variantId],
      )) as unknown[];
      if (!variant) throw notFound();
      const stocks = await this.change(tx, [{ variantId, delta }], { type, actor, reason });
      const stock = stocks.get(variantId)!;
      // `stock` is written with SQL, which the audit subscriber does not see.
      await this.audit.record(
        {
          action: 'inventory.adjust',
          entityType: 'product_variant',
          entityId: variantId,
          before: { stock: stock - delta },
          after: { stock },
          metadata: { type, reason },
        },
        manager,
      );
      return stock;
    });
  }

  private async apply(
    manager: EntityManager,
    variantId: string,
    delta: number,
  ): Promise<{ stock: number; productId: string }> {
    const [rows] = (await manager.query(
      `UPDATE product_variants
          SET stock = stock + $2::int
        WHERE id = $1 AND stock + $2::int BETWEEN 0 AND $3::int
        RETURNING stock, product_id`,
      [variantId, delta, InventoryLimits.QUANTITY_MAX],
    )) as [{ stock: number; product_id: string }[], number];
    const updated = rows[0];
    if (updated) return { stock: updated.stock, productId: updated.product_id };

    const [variant] = (await manager.query(`SELECT stock FROM product_variants WHERE id = $1`, [
      variantId,
    ])) as { stock: number }[];
    if (!variant) throw notFound();
    if (delta > 0) {
      throw DomainError.invalidField(
        'delta',
        'max',
        `A variant can have at most ${InventoryLimits.QUANTITY_MAX} in stock`,
      );
    }
    throw DomainError.conflict(ErrorCode.INSUFFICIENT_STOCK, 'Not enough stock', [
      { field: 'delta', variantId, available: variant.stock },
    ]);
  }

  /**
   * Called when a variant sold out or came back. The products are locked first, so of two
   * variants selling out at once the second sees the first.
   */
  private async refreshHasStock(manager: EntityManager, productIds: string[]): Promise<void> {
    await manager.query(
      `SELECT 1 FROM products WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [productIds],
    );
    await manager.query(
      `UPDATE products p
          SET has_stock = s.has_stock
         FROM (SELECT x.id, EXISTS (
                        SELECT 1 FROM product_variants v
                         WHERE v.product_id = x.id AND v.status = 'ACTIVE'
                           AND v.deleted_at IS NULL AND v.stock > 0) AS has_stock
                 FROM unnest($1::uuid[]) AS x(id)) s
        WHERE p.id = s.id AND p.has_stock <> s.has_stock`,
      [productIds],
    );
  }
}

function notFound(): DomainError {
  return DomainError.notFound('Variant not found');
}
