import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ErrorCode,
  FulfillmentIssueStatus,
  FulfillmentStage,
  FulfillmentTaskStatus,
  InventoryMovementType,
  IssueResolution,
  matchesScan,
  type MismatchReason,
  Permission,
  type PickIssueType,
  ShipmentStatus,
  STAGE_RULES,
  TaskItemIssue,
} from '@storeapp/shared';
import { DataSource } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { ProductVariant } from '../../catalog/entities/product-variant.entity';
import { type BookingPackage } from '../../couriers/providers/courier-provider.interface';
import { InventoryService } from '../../inventory/services/inventory.service';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { type Order } from '../../orders/entities/order.entity';
import { staffActor } from '../../orders/services/admin-order-actions.service';
import { OrderStatusService } from '../../orders/services/order-status.service';
import { ShipmentsService } from '../../shipments/services/shipments.service';
import { FulfillmentIssue } from '../entities/fulfillment-issue.entity';
import { FulfillmentTaskItem } from '../entities/fulfillment-task-item.entity';
import { FulfillmentTask } from '../entities/fulfillment-task.entity';
import { FulfillmentFlowService, notOpen } from './fulfillment-flow.service';

export interface CheckInput {
  quantityChecked: number;
  scannedValue?: string | null;
}

export interface IssueInput {
  type: PickIssueType;
  quantity: number;
  note: string | null;
}

export interface MismatchInput {
  items: { itemId: string; reason: MismatchReason; note: string | null }[];
  note: string | null;
}

type Work<T> = (tx: Tx, order: Order, task: FulfillmentTask) => Promise<T>;

/**
 * What the warehouse does with a task (docs/11-workflows.md §5). Every step locks the order,
 * then the task. A stage needs its own permission, and only who claimed a task works on it.
 */
@Injectable()
export class FulfillmentWorkService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly tx: TransactionService,
    private readonly status: OrderStatusService,
    private readonly flow: FulfillmentFlowService,
    private readonly inventory: InventoryService,
    private readonly shipments: ShipmentsService,
  ) {}

  /** The first one gets it; the other one gets 409 ALREADY_CLAIMED. */
  async claim(taskId: string, staff: AuthenticatedStaff): Promise<void> {
    await this.withTask(taskId, async (tx, order, task) => {
      assertStage(staff, task.stage);
      await this.flow.claim(tx, order, task, staff.id, staffActor(staff));
    });
  }

  /** By whoever has it, or by ADMIN for somebody else. */
  async release(taskId: string, staff: AuthenticatedStaff): Promise<void> {
    await this.withTask(taskId, async (tx, order, task) => {
      const admin = staff.permissions.includes(Permission.ORDERS_ASSIGN_TASKS);
      if (task.assignedTo !== staff.id && !admin) throw notYours();
      await this.flow.release(tx, order, task, staffActor(staff));
    });
  }

  /** Gives a task to somebody, also when another one has it. */
  async assign(taskId: string, staffUserId: string, staff: AuthenticatedStaff): Promise<void> {
    await this.withTask(taskId, async (tx, order, task) => {
      const actor = staffActor(staff);
      if (task.status === FulfillmentTaskStatus.CLAIMED && task.assignedTo !== staffUserId) {
        await this.flow.release(tx, order, task, actor);
      }
      await this.flow.claim(tx, order, task, staffUserId, actor);
    });
  }

  /** How many units of a line are in hand. A scan has to be of that line. */
  async check(
    taskId: string,
    itemId: string,
    input: CheckInput,
    staff: AuthenticatedStaff,
  ): Promise<void> {
    await this.withTask(taskId, async ({ manager }, _order, task) => {
      assertMine(task, staff);
      const item = await findItem(manager, task, itemId);
      if (input.quantityChecked > item.quantityExpected) {
        throw DomainError.invalidField('quantityChecked', 'max', 'More than the order has');
      }
      if (input.scannedValue) {
        const { variant, sku } = item.orderItem!;
        if (!matchesScan(input.scannedValue, { sku, barcode: variant?.barcode ?? null })) {
          throw new DomainError(
            ErrorCode.SCAN_MISMATCH,
            'The scanned code is of another item',
            HttpStatus.BAD_REQUEST,
            [{ field: 'scannedValue' }],
          );
        }
        item.scannedValue = input.scannedValue;
      }
      const checked = input.quantityChecked > 0;
      await manager.save(
        FulfillmentTaskItem,
        Object.assign(item, {
          quantityChecked: input.quantityChecked,
          checkedAt: checked ? new Date() : null,
          checkedBy: checked ? staff.id : null,
        }),
      );
    });
  }

  /**
   * Picked or verified: the order waits for the next stage. Packed: it needs a booking and its
   * label first, and then waits for the rider.
   */
  async complete(
    taskId: string,
    stages: readonly FulfillmentStage[],
    staff: AuthenticatedStaff,
  ): Promise<void> {
    await this.withTask(taskId, async (tx, order, task) => {
      assertMine(task, staff);
      if (!stages.includes(task.stage)) throw notOpen(task);
      if (task.stage === FulfillmentStage.PACK) {
        const shipment = await this.shipments.current(tx.manager, order.id, true);
        if (shipment?.status !== ShipmentStatus.BOOKED || !shipment.labelFileKey) {
          throw DomainError.conflict(
            ErrorCode.BOOKING_REQUIRED,
            'The parcel needs a courier booking and its label first',
          );
        }
      }
      await this.flow.complete(tx, order, task, staff.id, staffActor(staff));
    });
  }

  /** The verifier found something wrong: back to the picker, with what and why. */
  async mismatch(taskId: string, input: MismatchInput, staff: AuthenticatedStaff): Promise<void> {
    await this.withTask(taskId, async (tx, order, task) => {
      assertMine(task, staff);
      if (task.stage !== FulfillmentStage.VERIFY) throw notOpen(task);
      const flagged: FulfillmentTaskItem[] = [];
      for (const { itemId, reason, note } of input.items) {
        const item = await findItem(tx.manager, task, itemId);
        await tx.manager.save(
          FulfillmentTaskItem,
          Object.assign(item, { issue: reason, issueNote: note }),
        );
        flagged.push(item);
      }
      await this.flow.mismatch(tx, order, task, flagged, staff.id, staffActor(staff), {
        reasonCode: input.items[0]!.reason,
        ...(input.note && { note: input.note }),
      });
    });
  }

  /**
   * A line that cannot be picked. A damaged unit is written off and replaced when there is
   * another one in stock; anything else stops the order until ADMIN decides.
   */
  async reportIssue(
    taskId: string,
    itemId: string,
    input: IssueInput,
    staff: AuthenticatedStaff,
  ): Promise<FulfillmentIssue> {
    return this.withTask(taskId, async (tx, order, task) => {
      assertMine(task, staff);
      if (task.stage !== FulfillmentStage.PICK) throw notOpen(task);
      const { manager } = tx;
      const item = await findItem(manager, task, itemId);
      if (input.quantity > item.quantityExpected) {
        throw DomainError.invalidField('quantity', 'max', 'More than the order has');
      }
      const actor = staffActor(staff);
      const issue = manager.create(FulfillmentIssue, {
        orderId: order.id,
        taskId: task.id,
        orderItemId: item.orderItemId,
        ...input,
        reportedBy: staff.id,
        status: FulfillmentIssueStatus.OPEN,
      });

      const { variantId } = item.orderItem!;
      const stock = await this.inventory.lock(manager, [variantId]);
      if (input.type === TaskItemIssue.DAMAGED && (stock.get(variantId) ?? 0) >= input.quantity) {
        await this.inventory.change(tx, [{ variantId, delta: -input.quantity }], {
          type: InventoryMovementType.DAMAGED_WRITE_OFF,
          actor,
          reason: 'Damaged at picking',
          reference: { type: 'ORDER', id: order.id },
        });
        return manager.save(
          Object.assign(issue, {
            status: FulfillmentIssueStatus.RESOLVED,
            resolution: IssueResolution.REPLACED_FROM_STOCK,
            resolvedBy: staff.id,
            resolvedAt: new Date(),
          }),
        );
      }

      const found = item.quantityExpected - input.quantity;
      await manager.save(
        FulfillmentTaskItem,
        Object.assign(item, {
          issue: input.type,
          issueNote: input.note,
          quantityChecked: Math.min(item.quantityChecked, found),
        }),
      );
      await manager.save(issue);
      await this.flow.hold(tx, order, actor, 'REPORT_ISSUE', {
        reasonCode: input.type,
        ...(input.note && { note: input.note }),
      });
      return issue;
    });
  }

  /** Parcels weighed and measured: the courier is asked for a booking. Again after it failed. */
  async pack(
    taskId: string,
    packages: readonly BookingPackage[],
    staff: AuthenticatedStaff,
  ): Promise<void> {
    await this.withTask(taskId, async (tx, order, task) => {
      assertMine(task, staff);
      if (task.stage !== FulfillmentStage.PACK) throw notOpen(task);
      await this.shipments.request(tx, order, packages, staff.id, staffActor(staff));
    });
  }

  private async withTask<T>(taskId: string, work: Work<T>): Promise<T> {
    const { manager } = this.dataSource;
    const seen = await manager.findOneBy(FulfillmentTask, { id: taskId });
    if (!seen) throw DomainError.notFound('Task not found');
    return this.tx.run(async (tx) => {
      const order = await this.status.lock(tx.manager, seen.orderId);
      const task = await tx.manager.findOneOrFail(FulfillmentTask, {
        where: { id: taskId },
        lock: { mode: 'pessimistic_write' },
      });
      return work(tx, order, task);
    });
  }
}

/** With its line and variant, for the checks. */
async function findItem(
  manager: Tx['manager'],
  task: FulfillmentTask,
  itemId: string,
): Promise<FulfillmentTaskItem> {
  const item = await manager.findOneBy(FulfillmentTaskItem, { id: itemId, taskId: task.id });
  if (!item) throw DomainError.notFound('This task has no such line');
  item.orderItem = await manager.findOneByOrFail(OrderItem, { id: item.orderItemId });
  item.orderItem.variant =
    (await manager.findOne(ProductVariant, {
      where: { id: item.orderItem.variantId },
      withDeleted: true,
    })) ?? undefined;
  return item;
}

export function assertStage(staff: AuthenticatedStaff, stage: FulfillmentStage): void {
  if (staff.permissions.includes(STAGE_RULES[stage].permission)) return;
  throw new DomainError(
    ErrorCode.FORBIDDEN,
    'You do not have permission to work on this stage',
    HttpStatus.FORBIDDEN,
  );
}

function assertMine(task: FulfillmentTask, staff: AuthenticatedStaff): void {
  assertStage(staff, task.stage);
  if (task.status !== FulfillmentTaskStatus.CLAIMED) throw notOpen(task);
  if (task.assignedTo !== staff.id) throw notYours();
}

function notYours(): DomainError {
  return new DomainError(
    ErrorCode.TASK_NOT_YOURS,
    'Somebody else is working on this order',
    HttpStatus.FORBIDDEN,
  );
}
