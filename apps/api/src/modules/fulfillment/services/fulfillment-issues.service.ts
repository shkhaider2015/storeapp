import { Injectable } from '@nestjs/common';
import {
  ErrorCode,
  FulfillmentIssueStatus,
  InventoryMovementType,
  type IssueResolution,
  TaskItemIssue,
} from '@storeapp/shared';
import type { EntityManager } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor } from '../../../core/state-machine/state-machine.service';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { InventoryService } from '../../inventory/services/inventory.service';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { FulfillmentIssue } from '../entities/fulfillment-issue.entity';

/** Lines that could not be picked (docs/11-workflows.md §5). The caller has locked the order. */
@Injectable()
export class FulfillmentIssuesService {
  constructor(private readonly inventory: InventoryService) {}

  open(manager: EntityManager, orderId: string): Promise<FulfillmentIssue | null> {
    return manager.findOneBy(FulfillmentIssue, { orderId, status: FulfillmentIssueStatus.OPEN });
  }

  /** 409 while a line waits for ADMIN's decision: that decision is the way on. */
  async assertNone(manager: EntityManager, orderId: string): Promise<void> {
    if (await this.open(manager, orderId)) {
      throw DomainError.conflict(
        ErrorCode.FULFILLMENT_ISSUE_OPEN,
        'An item could not be picked: decide about that first',
      );
    }
  }

  async close(
    manager: EntityManager,
    issue: FulfillmentIssue,
    resolution: IssueResolution,
    by: { staffId: string | null; note: string | null },
  ): Promise<void> {
    await manager.save(
      Object.assign(issue, {
        status: FulfillmentIssueStatus.RESOLVED,
        resolution,
        resolutionNote: by.note ?? issue.resolutionNote,
        resolvedBy: by.staffId,
        resolvedAt: new Date(),
      }),
    );
  }

  /**
   * The order gave its units back to the stock, but these are not on the shelf: they are
   * missing (a count that was wrong) or damaged. Afterwards the ledger is true again.
   */
  async takeOff(tx: Tx, issue: FulfillmentIssue, actor: Actor): Promise<void> {
    const { variantId } = await tx.manager.findOneByOrFail(OrderItem, { id: issue.orderItemId });
    const damaged = issue.type === TaskItemIssue.DAMAGED;
    await this.inventory.change(tx, [{ variantId, delta: -issue.quantity }], {
      type: damaged
        ? InventoryMovementType.DAMAGED_WRITE_OFF
        : InventoryMovementType.MANUAL_ADJUSTMENT,
      actor,
      reason: damaged ? 'Damaged at picking' : 'Count discrepancy at picking',
      reference: { type: 'ORDER', id: issue.orderId },
    });
  }
}
