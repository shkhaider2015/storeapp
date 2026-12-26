import { HttpStatus, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  ErrorCode,
  FulfillmentLimits,
  FulfillmentStage,
  FulfillmentTaskStatus,
  Permission,
  STAGE_RULES,
} from '@storeapp/shared';
import { DataSource, In, type FindOptionsWhere } from 'typeorm';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { ProductVariant } from '../../catalog/entities/product-variant.entity';
import { type ImageDto } from '../../media/dto/image.dto';
import { ImagesService } from '../../media/services/images.service';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { Order } from '../../orders/entities/order.entity';
import { Shipment } from '../../shipments/entities/shipment.entity';
import {
  ShipmentQueryService,
  type ShipmentView,
} from '../../shipments/services/shipment-query.service';
import { ShipmentsService } from '../../shipments/services/shipments.service';
import { FulfillmentIssue } from '../entities/fulfillment-issue.entity';
import { FulfillmentTaskItem } from '../entities/fulfillment-task-item.entity';
import { FulfillmentTask } from '../entities/fulfillment-task.entity';
import { type Assignee, FulfillmentFlowService } from './fulfillment-flow.service';

const T = FulfillmentTaskStatus;

export interface QueueRow {
  task: FulfillmentTask;
  lines: number;
  units: number;
  /** The viewer did the other half of the check: somebody else has to take it. */
  barred: boolean;
}

export interface StageQueue {
  /** The oldest first, at most `FulfillmentLimits.QUEUE_MAX`. */
  waiting: QueueRow[];
  waitingTotal: number;
  /** The viewer's, on hold included. */
  mine: QueueRow[];
  /** What the others have, for ADMIN. */
  others: QueueRow[];
}

export interface TaskLine {
  orderItem: OrderItem;
  barcode: string | null;
  image: ImageDto | null;
  /** Null until the task is claimed, and for packing. */
  item: FulfillmentTaskItem | null;
  /** Why the verifier sent the order back. */
  previous: FulfillmentTaskItem | null;
}

export interface TaskDetail {
  task: FulfillmentTask;
  order: Order;
  lines: TaskLine[];
  mismatchNote: string | null;
  shipment: ShipmentView | null;
  /** From the catalog; the packer weighs the real parcel. Null when a weight is missing. */
  estimatedWeightGrams: number | null;
  barred: boolean;
}

export interface OrderFulfillment {
  tasks: FulfillmentTask[];
  issues: FulfillmentIssue[];
  /** The latest first, cancelled ones included. */
  shipments: ShipmentView[];
}

@Injectable()
export class FulfillmentQueryService {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly flow: FulfillmentFlowService,
    private readonly shipments: ShipmentsService,
    private readonly shipmentViews: ShipmentQueryService,
    private readonly images: ImagesService,
  ) {}

  async queue(stage: FulfillmentStage, staff: AuthenticatedStaff): Promise<StageQueue> {
    const admin = staff.permissions.includes(Permission.ORDERS_ASSIGN_TASKS);
    // A task that waits on hold is not there to be taken.
    const [waiting, waitingTotal] = await this.dataSource.manager.findAndCount(FulfillmentTask, {
      where: { stage, status: T.WAITING },
      relations: { order: true },
      order: { createdAt: 'ASC', id: 'ASC' },
      take: FulfillmentLimits.QUEUE_MAX,
    });
    const taken = await this.dataSource.manager.find(FulfillmentTask, {
      where: {
        stage,
        status: In([T.CLAIMED, T.BLOCKED]),
        ...(!admin && { assignedTo: staff.id }),
      },
      relations: { order: true, assignee: true },
      order: { claimedAt: 'ASC', id: 'ASC' },
      take: FulfillmentLimits.QUEUE_MAX,
    });
    const rows = await this.rows([...waiting, ...taken], stage, staff.id);
    const isMine = ({ task }: QueueRow) => task.assignedTo === staff.id;
    const held = rows.slice(waiting.length).filter(({ task }) => task.assignedTo !== null);
    return {
      waiting: rows.slice(0, waiting.length),
      waitingTotal,
      mine: held.filter(isMine),
      others: held.filter((row) => !isMine(row)),
    };
  }

  /** For people of the stage, and for ADMIN. Who sees what is up to the DTO. */
  async detail(taskId: string, staff: AuthenticatedStaff): Promise<TaskDetail> {
    const { manager } = this.dataSource;
    const task = await this.find({ id: taskId }, staff);
    const order = await manager.findOneOrFail(Order, {
      where: { id: task.orderId },
      relations: { selectedCourier: true },
    });
    const items = await manager.findBy(FulfillmentTaskItem, { taskId });
    const byLine = new Map(items.map((item) => [item.orderItemId, item]));
    const flagged = task.mismatchTaskId
      ? await manager.findBy(FulfillmentTaskItem, { taskId: task.mismatchTaskId })
      : [];
    const previous = new Map(
      flagged.filter((item) => item.issue !== null).map((item) => [item.orderItemId, item]),
    );
    const mismatch = task.mismatchTaskId
      ? await manager.findOneBy(FulfillmentTask, { id: task.mismatchTaskId })
      : null;
    // What was there to check stays readable after the order changed.
    const orderItems = items.length
      ? await manager.find(OrderItem, {
          where: { id: In([...byLine.keys()]) },
          order: { position: 'ASC' },
        })
      : await this.flow.lines(manager, task.orderId);
    const variants = await manager.find(ProductVariant, {
      where: { id: In(orderItems.map((line) => line.variantId)) },
      withDeleted: true,
    });
    const variantOf = new Map(variants.map((variant) => [variant.id, variant]));
    const images = await this.images.findByIds(
      manager,
      orderItems.map((line) => line.imageId),
    );
    const weights = orderItems.map((line) => {
      const grams = variantOf.get(line.variantId)?.weightGrams;
      return grams ? grams * line.quantity : null;
    });
    const shipment =
      task.stage === FulfillmentStage.PACK
        ? await this.shipments.current(manager, task.orderId)
        : null;
    return {
      task,
      order,
      lines: orderItems.map((orderItem) => ({
        orderItem,
        barcode: variantOf.get(orderItem.variantId)?.barcode ?? null,
        image: (orderItem.imageId && images.get(orderItem.imageId)) || null,
        item: byLine.get(orderItem.id) ?? null,
        previous: previous.get(orderItem.id) ?? null,
      })),
      mismatchNote: mismatch?.resultNote ?? null,
      shipment: shipment && (await this.shipmentViews.view(shipment.id)),
      estimatedWeightGrams: weights.every((w) => w !== null)
        ? weights.reduce<number>((sum, w) => sum + w!, 0)
        : null,
      barred: (await this.barredOrders([task.orderId], task.stage, staff.id)).has(task.orderId),
    };
  }

  async assignees(taskId: string): Promise<Assignee[]> {
    const { manager } = this.dataSource;
    const task = await manager.findOneBy(FulfillmentTask, { id: taskId });
    if (!task) throw DomainError.notFound('Task not found');
    return this.flow.assignees(manager, task.orderId, task.stage);
  }

  /** What the warehouse did with an order, for the order screen. */
  async ofOrder(orderId: string): Promise<OrderFulfillment> {
    const { manager } = this.dataSource;
    if (!(await manager.existsBy(Order, { id: orderId }))) {
      throw DomainError.notFound('Order not found');
    }
    const tasks = await manager.find(FulfillmentTask, {
      where: { orderId },
      relations: { assignee: true },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    const issues = await manager.find(FulfillmentIssue, {
      where: { orderId },
      relations: { orderItem: true, reporter: true, resolver: true },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
    const shipments = await manager.find(Shipment, {
      where: { orderId },
      order: { createdAt: 'DESC', id: 'DESC' },
      select: { id: true },
    });
    const views: ShipmentView[] = [];
    for (const { id } of shipments) views.push(await this.shipmentViews.view(id));
    return { tasks, issues, shipments: views };
  }

  private async find(
    where: FindOptionsWhere<FulfillmentTask>,
    staff: AuthenticatedStaff,
  ): Promise<FulfillmentTask> {
    const task = await this.dataSource.manager.findOne(FulfillmentTask, {
      where,
      relations: { assignee: true },
    });
    if (!task) throw DomainError.notFound('Task not found');
    const allowed = [STAGE_RULES[task.stage].permission, Permission.ORDERS_ASSIGN_TASKS];
    if (!allowed.some((permission) => staff.permissions.includes(permission))) {
      throw new DomainError(
        ErrorCode.FORBIDDEN,
        'You do not have permission to see this stage',
        HttpStatus.FORBIDDEN,
      );
    }
    return task;
  }

  private async rows(
    tasks: readonly FulfillmentTask[],
    stage: FulfillmentStage,
    staffId: string,
  ): Promise<QueueRow[]> {
    if (!tasks.length) return [];
    const orderIds = tasks.map((task) => task.orderId);
    const sums = (await this.dataSource.manager.query(
      `SELECT order_id AS "orderId", count(*)::int AS lines, sum(quantity)::int AS units
         FROM order_items
        WHERE order_id = ANY($1::uuid[]) AND quantity > 0
        GROUP BY order_id`,
      [orderIds],
    )) as { orderId: string; lines: number; units: number }[];
    const byOrder = new Map(sums.map((row) => [row.orderId, row]));
    const barred = await this.barredOrders(orderIds, stage, staffId);
    return tasks.map((task) => ({
      task,
      lines: byOrder.get(task.orderId)?.lines ?? 0,
      units: byOrder.get(task.orderId)?.units ?? 0,
      barred: barred.has(task.orderId),
    }));
  }

  /** Of these orders, those the person may not take at this stage (separation of duties). */
  private async barredOrders(
    orderIds: readonly string[],
    stage: FulfillmentStage,
    staffId: string,
  ): Promise<Set<string>> {
    if (stage === FulfillmentStage.PACK || !orderIds.length) return new Set();
    const other = stage === FulfillmentStage.PICK ? FulfillmentStage.VERIFY : FulfillmentStage.PICK;
    const done = await this.dataSource.manager.find(FulfillmentTask, {
      where: { orderId: In([...orderIds]), stage: other, completedBy: staffId },
      select: { id: true, orderId: true },
    });
    return new Set(done.map((task) => task.orderId));
  }
}
