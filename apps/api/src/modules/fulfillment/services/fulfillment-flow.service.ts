import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ErrorCode,
  FulfillmentStage,
  fulfillmentTaskMachine,
  FulfillmentTaskStatus,
  isChecklistComplete,
  type Permission,
  STAGE_RULES,
  StatusEntityType,
  SystemRole,
} from '@storeapp/shared';
import { type EntityManager, In, MoreThan } from 'typeorm';
import { DomainError } from '../../../core/http/domain-error';
import { type Actor, StateMachineService } from '../../../core/state-machine/state-machine.service';
import { StatusHistory } from '../../../core/state-machine/status-history.entity';
import { type Tx } from '../../../core/state-machine/transaction.service';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { type Order } from '../../orders/entities/order.entity';
import { OrderStatusService, type StatusReason } from '../../orders/services/order-status.service';
import { FulfillmentTaskItem } from '../entities/fulfillment-task-item.entity';
import { FulfillmentTask } from '../entities/fulfillment-task.entity';

const T = FulfillmentTaskStatus;
const ACTIVE = [T.WAITING, T.CLAIMED, T.BLOCKED];

/** Who may take a task, for the assign screen. */
export interface Assignee {
  id: string;
  fullName: string;
  /** False: they did the other half of the check on this order. */
  eligible: boolean;
}

/** A flagged line of a verification. */
export interface Mismatch {
  orderItemId: string;
}

interface NewTask {
  /** Claims it at once, when they still may. */
  assignTo?: string | null;
  mismatchTaskId?: string;
  /** Units already checked, by order line: what a previous round got right. */
  checked?: ReadonlyMap<string, number>;
}

const NEXT_STAGE: Readonly<Record<FulfillmentStage, FulfillmentStage | null>> = {
  PICK: FulfillmentStage.VERIFY,
  VERIFY: FulfillmentStage.PACK,
  PACK: null,
};

/**
 * Moves an order and its fulfillment task together (docs/03-state-machines.md §3). Every
 * method runs in the caller's transaction, after the caller locked the order: the task is
 * locked second, always.
 */
@Injectable()
export class FulfillmentFlowService {
  constructor(
    private readonly stateMachine: StateMachineService,
    private readonly status: OrderStatusService,
  ) {}

  /** The one task of the order that has not ended, locked. */
  async active(manager: EntityManager, orderId: string): Promise<FulfillmentTask | null> {
    return manager.findOne(FulfillmentTask, {
      where: { orderId, status: In(ACTIVE) },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /** The order was confirmed (or starts over): it waits for a picker. */
  async startPicking(tx: Tx, order: Order, actor: Actor): Promise<FulfillmentTask> {
    return this.open(tx, order, FulfillmentStage.PICK, actor);
  }

  async claim(
    tx: Tx,
    order: Order,
    task: FulfillmentTask,
    staffId: string,
    actor: Actor,
  ): Promise<void> {
    if (task.status !== T.WAITING) {
      if (task.status === T.CLAIMED && task.assignedTo === staffId) return;
      if (task.status === T.CLAIMED) {
        throw DomainError.conflict(ErrorCode.ALREADY_CLAIMED, 'Somebody else took this order');
      }
      throw notOpen(task);
    }
    await this.assertEligible(tx.manager, order.id, task.stage, staffId);
    await this.status.move(tx, order, STAGE_RULES[task.stage].claim, actor);
    await this.take(tx, task, staffId, actor);
  }

  /** Back to the queue. What was ticked is forgotten: the next person checks it themselves. */
  async release(
    tx: Tx,
    order: Order,
    task: FulfillmentTask,
    actor: Actor,
    why?: StatusReason,
  ): Promise<void> {
    if (task.status !== T.CLAIMED) throw notOpen(task);
    await this.status.move(tx, order, STAGE_RULES[task.stage].release, actor, why);
    await this.moveTask(tx, task, 'RELEASE', actor, why);
    await this.empty(tx.manager, task);
  }

  /** Ends the stage and opens the next one. */
  async complete(
    tx: Tx,
    order: Order,
    task: FulfillmentTask,
    staffId: string,
    actor: Actor,
  ): Promise<void> {
    if (task.status !== T.CLAIMED) throw notOpen(task);
    if (task.stage !== FulfillmentStage.PACK) {
      const items = await tx.manager.findBy(FulfillmentTaskItem, { taskId: task.id });
      if (!isChecklistComplete(items)) {
        throw DomainError.conflict(ErrorCode.TASK_INCOMPLETE, 'Not every item is checked yet');
      }
    }
    await this.moveTask(tx, task, 'COMPLETE', actor);
    await tx.manager.save(Object.assign(task, { completedAt: new Date(), completedBy: staffId }));
    await this.status.move(tx, order, STAGE_RULES[task.stage].complete, actor);
    const next = NEXT_STAGE[task.stage];
    if (next) await this.open(tx, order, next, actor);
  }

  /**
   * The verifier found something wrong: the order is picked again, by the same picker when
   * they still can. Lines that were right keep their ticks for them.
   */
  async mismatch(
    tx: Tx,
    order: Order,
    task: FulfillmentTask,
    flagged: readonly Mismatch[],
    staffId: string,
    actor: Actor,
    why: StatusReason,
  ): Promise<void> {
    const { manager } = tx;
    if (task.stage !== FulfillmentStage.VERIFY || task.status !== T.CLAIMED) throw notOpen(task);
    await this.moveTask(tx, task, 'MISMATCH', actor, why);
    await manager.save(
      Object.assign(task, {
        completedAt: new Date(),
        completedBy: staffId,
        resultNote: why.note ?? null,
      }),
    );
    await this.status.move(tx, order, 'VERIFY_MISMATCH', actor, why);

    const wrong = new Set(flagged.map((line) => line.orderItemId));
    const lines = await this.lines(manager, order.id);
    const picker = await this.lastDoneBy(manager, order.id, FulfillmentStage.PICK);
    await this.reopen(tx, order, FulfillmentStage.PICK, picker, actor, {
      mismatchTaskId: task.id,
      checked: new Map(
        lines.filter((line) => !wrong.has(line.id)).map((line) => [line.id, line.quantity]),
      ),
    });
  }

  /** ADMIN held the order: whoever works on it stops, and has it back afterwards. */
  async hold(
    tx: Tx,
    order: Order,
    actor: Actor,
    event: 'HOLD' | 'REPORT_ISSUE',
    why: StatusReason,
  ) {
    const task = await this.active(tx.manager, order.id);
    // Before the status: the CHECK wants it set whenever the order is ON_HOLD.
    await tx.manager.save(Object.assign(order, { heldFromStatus: order.status }));
    await this.status.move(tx, order, 'HOLD', actor, why);
    if (task) await this.moveTask(tx, task, event, actor, why);
  }

  /**
   * Goes on where the order was held: with the same person when they still can, else from the
   * queue of that stage. Without a task (its items changed) it is picked from the start.
   */
  async resume(
    tx: Tx,
    order: Order,
    actor: Actor,
    event: 'RESUME' | 'RESOLVE_ISSUE',
    why: StatusReason,
  ): Promise<void> {
    const { manager } = tx;
    const task = await this.active(manager, order.id);
    const reason = { ...why, metadata: { heldFrom: order.heldFromStatus } };
    if (!task) {
      await this.status.move(tx, order, 'RESUME', actor, reason);
      await this.startPicking(tx, order, actor);
    } else if (!task.assignedTo) {
      await this.status.move(tx, order, 'RESUME', actor, reason);
      await this.moveTask(tx, task, 'REQUEUE', actor);
    } else {
      const rules = STAGE_RULES[task.stage];
      await this.status.move(tx, order, rules.resume, actor, reason);
      if (await this.isEligible(manager, order.id, task.stage, task.assignedTo)) {
        await this.moveTask(tx, task, event, actor);
      } else {
        await this.status.move(tx, order, rules.release, actor);
        await this.moveTask(tx, task, 'REQUEUE', actor);
        await this.empty(manager, task);
      }
    }
    await manager.save(Object.assign(order, { heldFromStatus: null }));
  }

  /** The items changed: whatever was picked, verified or packed starts over. */
  async restart(tx: Tx, order: Order, actor: Actor, note: string): Promise<void> {
    await this.endActive(tx, order, actor, 'ITEMS_CHANGED');
    await this.status.move(tx, order, 'EDIT_RESTART', actor, { note });
    await this.startPicking(tx, order, actor);
  }

  /** The items of an order on hold changed: releasing it starts from the beginning. */
  async itemsChangedOnHold(tx: Tx, order: Order, actor: Actor): Promise<void> {
    await this.endActive(tx, order, actor, 'ITEMS_CHANGED');
  }

  /**
   * An issue was solved by changing the items: a new round for the same picker, who keeps
   * what they already found.
   */
  async repick(tx: Tx, order: Order, actor: Actor, why: StatusReason): Promise<void> {
    const { manager } = tx;
    const blocked = await this.active(manager, order.id);
    const done = blocked ? await manager.findBy(FulfillmentTaskItem, { taskId: blocked.id }) : [];
    const picker = blocked?.assignedTo ?? null;
    await this.endActive(tx, order, actor, 'ITEMS_CHANGED');
    await this.status.move(tx, order, 'RESUME_PICK', actor, {
      ...why,
      metadata: { heldFrom: order.heldFromStatus },
    });
    await manager.save(Object.assign(order, { heldFromStatus: null }));
    await this.reopen(tx, order, FulfillmentStage.PICK, picker, actor, {
      checked: new Map(done.map((item) => [item.orderItemId, item.quantityChecked])),
    });
  }

  async cancelOpen(tx: Tx, order: Order, actor: Actor): Promise<void> {
    await this.endActive(tx, order, actor, 'ORDER_CANCELLED');
  }

  /** The booking of a packed order is gone or changed: back to whoever packed it. */
  async reopenPacking(tx: Tx, order: Order, actor: Actor, why: StatusReason): Promise<void> {
    await this.status.move(tx, order, 'REBOOK', actor, why);
    const packer = await this.lastDoneBy(tx.manager, order.id, FulfillmentStage.PACK);
    await this.reopen(tx, order, FulfillmentStage.PACK, packer, actor, {});
  }

  /** Everybody with the permission of the stage, and whether they may take this order. */
  async assignees(
    manager: EntityManager,
    orderId: string,
    stage: FulfillmentStage,
  ): Promise<Assignee[]> {
    const barred = await this.barred(manager, orderId, stage);
    return (await this.staffFor(manager, stage)).map((row) => ({
      ...row,
      eligible: !barred.has(row.id),
    }));
  }

  async assertEligible(
    manager: EntityManager,
    orderId: string,
    stage: FulfillmentStage,
    staffId: string,
  ): Promise<void> {
    if (!(await this.staffFor(manager, stage, staffId)).length) {
      throw DomainError.conflict(
        ErrorCode.STAFF_NOT_ELIGIBLE,
        'This person is not active or may not work on this stage',
      );
    }
    if ((await this.barred(manager, orderId, stage)).has(staffId)) {
      throw new DomainError(
        ErrorCode.SOD_PICKER_CANNOT_VERIFY,
        'The same person cannot pick and verify an order',
        HttpStatus.CONFLICT,
      );
    }
  }

  /** What there is to pick or verify. Lines that staff removed keep quantity 0. */
  lines(manager: EntityManager, orderId: string): Promise<OrderItem[]> {
    return manager.find(OrderItem, {
      where: { orderId, quantity: MoreThan(0) },
      order: { position: 'ASC' },
    });
  }

  private async isEligible(
    manager: EntityManager,
    orderId: string,
    stage: FulfillmentStage,
    staffId: string,
  ): Promise<boolean> {
    const [holds, barred] = [
      await this.staffFor(manager, stage, staffId),
      await this.barred(manager, orderId, stage),
    ];
    return holds.length > 0 && !barred.has(staffId);
  }

  /** The order is at `working` already; without somebody to work on it, it goes to the queue. */
  private async reopen(
    tx: Tx,
    order: Order,
    stage: FulfillmentStage,
    staffId: string | null,
    actor: Actor,
    options: Omit<NewTask, 'assignTo'>,
  ): Promise<void> {
    if (staffId && (await this.isEligible(tx.manager, order.id, stage, staffId))) {
      await this.open(tx, order, stage, actor, { ...options, assignTo: staffId });
      return;
    }
    await this.status.move(tx, order, STAGE_RULES[stage].release, actor);
    await this.open(tx, order, stage, actor, { mismatchTaskId: options.mismatchTaskId });
  }

  private async open(
    tx: Tx,
    order: Order,
    stage: FulfillmentStage,
    actor: Actor,
    options: NewTask = {},
  ): Promise<FulfillmentTask> {
    const { manager } = tx;
    const round =
      (await manager.maximum(FulfillmentTask, 'round', { orderId: order.id, stage })) ?? 0;
    const assignee = options.assignTo ?? null;
    const task = await manager.save(
      manager.create(FulfillmentTask, {
        orderId: order.id,
        stage,
        round: round + 1,
        status: assignee ? T.CLAIMED : T.WAITING,
        assignedTo: assignee,
        claimedAt: assignee ? new Date() : null,
        mismatchTaskId: options.mismatchTaskId ?? null,
      }),
    );
    await manager.save(
      manager.create(StatusHistory, {
        entityType: StatusEntityType.FULFILLMENT_TASK,
        entityId: task.id,
        orderId: order.id,
        field: 'status',
        fromStatus: null,
        toStatus: task.status,
        event: 'OPEN',
        actorType: actor.type,
        actorId: actor.id ?? null,
        metadata: { stage, round: task.round, ...(assignee && { assignedTo: assignee }) },
      }),
    );
    if (assignee) await this.fill(manager, task, options.checked);
    return task;
  }

  private async take(tx: Tx, task: FulfillmentTask, staffId: string, actor: Actor): Promise<void> {
    await this.moveTask(tx, task, 'CLAIM', actor, { metadata: { assignedTo: staffId } });
    await tx.manager.save(Object.assign(task, { assignedTo: staffId, claimedAt: new Date() }));
    await this.fill(tx.manager, task);
  }

  /** The checklist, copied from the order as it is now. Packing has none. */
  private async fill(
    manager: EntityManager,
    task: FulfillmentTask,
    checked: ReadonlyMap<string, number> = new Map(),
  ): Promise<void> {
    if (task.stage === FulfillmentStage.PACK) return;
    const lines = await this.lines(manager, task.orderId);
    await manager.save(
      lines.map((line) => {
        const quantityChecked = Math.min(checked.get(line.id) ?? 0, line.quantity);
        return manager.create(FulfillmentTaskItem, {
          taskId: task.id,
          orderItemId: line.id,
          quantityExpected: line.quantity,
          quantityChecked,
          checkedAt: quantityChecked ? new Date() : null,
          checkedBy: quantityChecked ? task.assignedTo : null,
        });
      }),
    );
  }

  private async empty(manager: EntityManager, task: FulfillmentTask): Promise<void> {
    await manager.delete(FulfillmentTaskItem, { taskId: task.id });
    await manager.save(Object.assign(task, { assignedTo: null, claimedAt: null }));
  }

  private async endActive(
    tx: Tx,
    order: Order,
    actor: Actor,
    event: 'ITEMS_CHANGED' | 'ORDER_CANCELLED',
  ): Promise<void> {
    const task = await this.active(tx.manager, order.id);
    if (task) await this.moveTask(tx, task, event, actor);
  }

  private async moveTask(
    tx: Tx,
    task: FulfillmentTask,
    event: string,
    actor: Actor,
    why: StatusReason = {},
  ): Promise<void> {
    const { to } = await this.stateMachine.transition<FulfillmentTaskStatus>(tx, {
      machine: fulfillmentTaskMachine,
      entityType: StatusEntityType.FULFILLMENT_TASK,
      target: { table: 'fulfillment_tasks', id: task.id, versionColumn: null },
      from: task.status,
      event,
      actor,
      orderId: task.orderId,
      ...why,
      metadata: { stage: task.stage, round: task.round, ...why.metadata },
    });
    task.status = to;
  }

  private async lastDoneBy(
    manager: EntityManager,
    orderId: string,
    stage: FulfillmentStage,
  ): Promise<string | null> {
    const task = await manager.findOne(FulfillmentTask, {
      where: { orderId, stage, status: T.DONE },
      order: { round: 'DESC' },
    });
    return task?.completedBy ?? null;
  }

  /** Separation of duties (CLAUDE.md rule 13): who did the other half, in any round. */
  private async barred(
    manager: EntityManager,
    orderId: string,
    stage: FulfillmentStage,
  ): Promise<Set<string>> {
    if (stage === FulfillmentStage.PACK) return new Set();
    const other = stage === FulfillmentStage.PICK ? FulfillmentStage.VERIFY : FulfillmentStage.PICK;
    const tasks = await manager.findBy(FulfillmentTask, { orderId, stage: other });
    return new Set(tasks.flatMap(({ completedBy }) => (completedBy ? [completedBy] : [])));
  }

  private async staffFor(
    manager: EntityManager,
    stage: FulfillmentStage,
    staffId: string | null = null,
  ): Promise<{ id: string; fullName: string }[]> {
    const permission: Permission = STAGE_RULES[stage].permission;
    return (await manager.query(
      `SELECT u.id, u.full_name AS "fullName"
         FROM staff_users u
        WHERE u.status = 'ACTIVE'
          AND ($3::uuid IS NULL OR u.id = $3::uuid)
          AND EXISTS (
            SELECT 1
              FROM staff_user_roles ur
              JOIN roles r ON r.id = ur.role_id
              LEFT JOIN role_permissions rp ON rp.role_id = r.id AND rp.permission_code = $1
             WHERE ur.staff_user_id = u.id AND (r.code = $2 OR rp.permission_code IS NOT NULL))
        ORDER BY u.full_name, u.id`,
      [permission, SystemRole.SUPER_ADMIN, staffId],
    )) as { id: string; fullName: string }[];
  }
}

export function notOpen(task: Pick<FulfillmentTask, 'status'>): DomainError {
  return DomainError.conflict(
    ErrorCode.TASK_NOT_OPEN,
    `This task cannot be worked on: it is ${task.status}`,
    [{ status: task.status }],
  );
}
