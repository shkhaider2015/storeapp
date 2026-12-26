import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ADMIN_ISSUE_RESOLUTIONS,
  type AdminIssueResolution,
  amountToCollect,
  BalanceChoice,
  CouponDecision,
  FulfillmentIssueStatus,
  FulfillmentLimits,
  FulfillmentStage,
  FulfillmentTaskStatus,
  IssueResolution,
  Locale,
  LOCALES,
  MISMATCH_REASONS,
  type MismatchReason,
  OrderAdminLimits,
  OrderStatus,
  PaymentMethod,
  PICK_ISSUE_TYPES,
  type PickIssueType,
  TaskItemIssue,
} from '@storeapp/shared';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { IntField, MayBeOmitted, NullableTextField, VersionField } from '../../../core/http/fields';
import { CartOptionDto } from '../../cart/dto/cart.dto';
import {
  PackageDto,
  ShipmentCourierDto,
  ShipmentDto,
  toShipmentDto,
} from '../../shipments/dto/shipment.dto';
import { StoreImageDto } from '../../storefront/dto/store-image.dto';
import { toStoreImage } from '../../storefront/storefront.mapper';
import { type FulfillmentIssue } from '../entities/fulfillment-issue.entity';
import { type FulfillmentTask } from '../entities/fulfillment-task.entity';
import {
  type OrderFulfillment,
  type QueueRow,
  type StageQueue,
  type TaskDetail,
  type TaskLine,
} from '../services/fulfillment-query.service';

// ---------------------------------------------------------------- requests

export class AssignTaskDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  staffUserId!: string;
}

export class CheckItemDto {
  @IntField({
    min: 0,
    max: OrderAdminLimits.LINE_QUANTITY_MAX,
    description: 'Units in hand, not how many more',
  })
  quantityChecked!: number;

  @NullableTextField(FulfillmentLimits.SCAN_MAX, 'SKU or barcode: must be of this line')
  scannedValue?: string | null;
}

export class ReportIssueDto {
  @ApiProperty({ enum: PICK_ISSUE_TYPES, enumName: 'PickIssueType' })
  @IsIn(PICK_ISSUE_TYPES)
  type!: PickIssueType;

  @IntField({ min: 1, max: OrderAdminLimits.LINE_QUANTITY_MAX, description: 'Units affected' })
  quantity!: number;

  @NullableTextField(FulfillmentLimits.NOTE_MAX)
  note: string | null = null;
}

export class MismatchItemDto {
  @ApiProperty({ format: 'uuid', description: 'Line of the task' })
  @IsUUID()
  itemId!: string;

  @ApiProperty({ enum: MISMATCH_REASONS, enumName: 'MismatchReason' })
  @IsIn(MISMATCH_REASONS)
  reason!: MismatchReason;

  @NullableTextField(FulfillmentLimits.NOTE_MAX)
  note: string | null = null;
}

export class MismatchDto {
  @ApiProperty({ type: [MismatchItemDto], minItems: 1, maxItems: OrderAdminLimits.LINES_MAX })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(OrderAdminLimits.LINES_MAX)
  @ArrayUnique((item: MismatchItemDto) => item.itemId)
  @ValidateNested({ each: true })
  @Type(() => MismatchItemDto)
  items!: MismatchItemDto[];

  @NullableTextField(FulfillmentLimits.NOTE_MAX)
  note: string | null = null;
}

export class PackagesDto {
  @ApiProperty({ type: [PackageDto], minItems: 1, maxItems: FulfillmentLimits.PACKAGES_MAX })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(FulfillmentLimits.PACKAGES_MAX)
  @ValidateNested({ each: true })
  @Type(() => PackageDto)
  packages!: PackageDto[];
}

export class ResolveIssueDto {
  @ApiProperty({ enum: ADMIN_ISSUE_RESOLUTIONS, enumName: 'AdminIssueResolution' })
  @IsIn(ADMIN_ISSUE_RESOLUTIONS)
  resolution!: AdminIssueResolution;

  @NullableTextField(OrderAdminLimits.REASON_MAX, 'Required with WAIT_FOR_RESTOCK')
  note: string | null = null;

  @VersionField()
  version!: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'SUBSTITUTED: the variant sold instead' })
  @MayBeOmitted()
  @IsUUID()
  variantId?: string;

  @ApiPropertyOptional({ enum: CouponDecision, enumName: 'CouponDecision' })
  @MayBeOmitted()
  @IsIn(Object.values(CouponDecision))
  couponDecision?: CouponDecision;

  @ApiPropertyOptional({ enum: BalanceChoice, enumName: 'BalanceChoice' })
  @MayBeOmitted()
  @IsIn(Object.values(BalanceChoice))
  balanceChoice?: BalanceChoice;
}

// ---------------------------------------------------------------- responses

export class TaskAssigneeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() fullName!: string;
}

export class AssigneeDto extends TaskAssigneeDto {
  @ApiProperty({ description: 'False: they did the other half of the check on this order' })
  eligible!: boolean;
}

export class TaskSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: FulfillmentStage, enumName: 'FulfillmentStage' }) stage!: FulfillmentStage;
  @ApiProperty({ enum: FulfillmentTaskStatus, enumName: 'FulfillmentTaskStatus' })
  status!: FulfillmentTaskStatus;
  @ApiProperty({ type: 'integer', description: 'More than 1: done again' }) round!: number;
  @ApiProperty({ description: 'Sent back by a verifier' }) mismatch!: boolean;
  @ApiProperty({ type: TaskAssigneeDto, nullable: true }) assignee!: TaskAssigneeDto | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) claimedAt!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) completedAt!: string | null;
}

export class QueueTaskDto extends TaskSummaryDto {
  @ApiProperty({ format: 'uuid' }) orderId!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ type: 'integer' }) lines!: number;
  @ApiProperty({ type: 'integer' }) units!: number;
  @ApiProperty({ description: 'The caller picked it (or verified it) and may not take it' })
  barred!: boolean;
}

export class StageQueueDto {
  @ApiProperty({ type: [QueueTaskDto], description: 'The oldest first' })
  waiting!: QueueTaskDto[];
  @ApiProperty({ type: 'integer' }) waitingTotal!: number;
  @ApiProperty({ type: [QueueTaskDto], description: "The caller's, on hold included" })
  mine!: QueueTaskDto[];
  @ApiProperty({ type: [QueueTaskDto], description: 'Of others; only with orders.assign_tasks' })
  others!: QueueTaskDto[];
}

export class PreviousProblemDto {
  @ApiProperty({ enum: TaskItemIssue, enumName: 'TaskItemIssue' }) reason!: TaskItemIssue;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
}

export class TaskLineDto {
  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Once claimed' })
  itemId!: string | null;
  @ApiProperty({ format: 'uuid' }) orderItemId!: string;
  @ApiProperty() sku!: string;
  @ApiProperty({ type: String, nullable: true }) barcode!: string | null;
  @ApiProperty() nameEn!: string;
  @ApiProperty() nameUr!: string;
  @ApiProperty({ type: [CartOptionDto] }) options!: CartOptionDto[];
  @ApiProperty({ type: StoreImageDto, nullable: true }) image!: StoreImageDto | null;
  @ApiProperty({ type: 'integer' }) quantityExpected!: number;
  @ApiProperty({ type: 'integer' }) quantityChecked!: number;
  @ApiProperty({ enum: TaskItemIssue, enumName: 'TaskItemIssue', nullable: true })
  issue!: TaskItemIssue | null;
  @ApiProperty({ type: String, nullable: true }) issueNote!: string | null;
  @ApiProperty({ type: PreviousProblemDto, nullable: true, description: 'From the verifier' })
  previous!: PreviousProblemDto | null;
}

/** Only for packing: pickers and verifiers do not see who an order is for. */
export class PackingDto {
  @ApiProperty() recipientName!: string;
  @ApiProperty() recipientPhoneE164!: string;
  @ApiProperty() cityEn!: string;
  @ApiProperty() cityUr!: string;
  @ApiProperty() addressLine1!: string;
  @ApiProperty({ type: String, nullable: true }) addressLine2!: string | null;
  @ApiProperty({ type: String, nullable: true }) area!: string | null;
  @ApiProperty({ type: String, nullable: true }) landmark!: string | null;
  @ApiProperty({ type: String, nullable: true }) customerNote!: string | null;
  @ApiProperty({ enum: PaymentMethod, enumName: 'PaymentMethod' }) paymentMethod!: PaymentMethod;
  @ApiProperty({ type: 'integer', description: 'Paisa' }) amountToCollect!: number;
  @ApiProperty({ type: ShipmentCourierDto, nullable: true }) courier!: ShipmentCourierDto | null;
  @ApiProperty({ type: 'integer', nullable: true, description: 'From the catalog' })
  estimatedWeightGrams!: number | null;
  @ApiProperty({ type: ShipmentDto, nullable: true }) shipment!: ShipmentDto | null;
}

export class TaskDto extends TaskSummaryDto {
  @ApiProperty({ format: 'uuid' }) orderId!: string;
  @ApiProperty() orderNumber!: string;
  @ApiProperty({ enum: OrderStatus, enumName: 'OrderStatus' }) orderStatus!: OrderStatus;
  @ApiProperty({ enum: LOCALES, description: 'Of the customer: papers are printed in it' })
  orderLocale!: Locale;
  @ApiProperty() barred!: boolean;
  @ApiProperty({ type: [TaskLineDto] }) lines!: TaskLineDto[];
  @ApiProperty({ type: String, nullable: true, description: 'From the verifier' })
  mismatchNote!: string | null;
  @ApiProperty({ type: PackingDto, nullable: true, description: 'PACK tasks only' })
  packing!: PackingDto | null;
}

/** What to poll after asking for a booking. */
export class BookingDto {
  @ApiProperty({ type: ShipmentDto, nullable: true }) shipment!: ShipmentDto | null;
  @ApiProperty({ description: 'Booked, and the label is here: it can be marked ready' })
  ready!: boolean;
}

export class IssueDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) taskId!: string;
  @ApiProperty({ format: 'uuid' }) orderItemId!: string;
  @ApiProperty() sku!: string;
  @ApiProperty() nameEn!: string;
  @ApiProperty() nameUr!: string;
  @ApiProperty({ enum: PICK_ISSUE_TYPES, enumName: 'PickIssueType' }) type!: PickIssueType;
  @ApiProperty({ type: 'integer' }) quantity!: number;
  @ApiProperty({ type: String, nullable: true }) note!: string | null;
  @ApiProperty({ type: String, nullable: true }) reportedBy!: string | null;
  @ApiProperty({ enum: FulfillmentIssueStatus, enumName: 'FulfillmentIssueStatus' })
  status!: FulfillmentIssueStatus;
  @ApiProperty({ enum: IssueResolution, enumName: 'IssueResolution', nullable: true })
  resolution!: IssueResolution | null;
  @ApiProperty({ type: String, nullable: true }) resolutionNote!: string | null;
  @ApiProperty({ type: String, nullable: true }) resolvedBy!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) resolvedAt!: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}

export class OrderFulfillmentDto {
  @ApiProperty({ type: [TaskSummaryDto], description: 'The oldest first' })
  tasks!: TaskSummaryDto[];
  @ApiProperty({ type: [IssueDto], description: 'The latest first' }) issues!: IssueDto[];
  @ApiProperty({ type: [ShipmentDto], description: 'The latest first, cancelled ones too' })
  shipments!: ShipmentDto[];
}

function toTaskSummaryDto(task: FulfillmentTask): TaskSummaryDto {
  return {
    id: task.id,
    stage: task.stage,
    status: task.status,
    round: task.round,
    mismatch: task.mismatchTaskId !== null,
    assignee: task.assignee ? { id: task.assignee.id, fullName: task.assignee.fullName } : null,
    createdAt: task.createdAt.toISOString(),
    claimedAt: task.claimedAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
  };
}

function toQueueTaskDto({ task, lines, units, barred }: QueueRow): QueueTaskDto {
  return {
    ...toTaskSummaryDto(task),
    orderId: task.orderId,
    orderNumber: task.order!.orderNumber,
    lines,
    units,
    barred,
  };
}

export function toStageQueueDto(queue: StageQueue): StageQueueDto {
  return {
    waiting: queue.waiting.map(toQueueTaskDto),
    waitingTotal: queue.waitingTotal,
    mine: queue.mine.map(toQueueTaskDto),
    others: queue.others.map(toQueueTaskDto),
  };
}

function toTaskLineDto({ orderItem, barcode, image, item, previous }: TaskLine): TaskLineDto {
  return {
    itemId: item?.id ?? null,
    orderItemId: orderItem.id,
    sku: orderItem.sku,
    barcode,
    nameEn: orderItem.productNameEn,
    nameUr: orderItem.productNameUr,
    options: orderItem.variantOptions,
    image: toStoreImage(image),
    quantityExpected: item?.quantityExpected ?? orderItem.quantity,
    quantityChecked: item?.quantityChecked ?? 0,
    issue: item?.issue ?? null,
    issueNote: item?.issueNote ?? null,
    previous: previous?.issue ? { reason: previous.issue, note: previous.issueNote } : null,
  };
}

function toPackingDto({ order, shipment, estimatedWeightGrams }: TaskDetail): PackingDto {
  const { selectedCourier } = order;
  return {
    recipientName: order.shipFullName,
    recipientPhoneE164: order.shipPhoneE164,
    cityEn: order.shipCityNameEn,
    cityUr: order.shipCityNameUr,
    addressLine1: order.shipAddressLine1,
    addressLine2: order.shipAddressLine2,
    area: order.shipArea,
    landmark: order.shipLandmark,
    customerNote: order.customerNote,
    paymentMethod: order.paymentMethod,
    amountToCollect: amountToCollect(order),
    courier: selectedCourier
      ? { id: selectedCourier.id, code: selectedCourier.code, name: selectedCourier.name }
      : null,
    estimatedWeightGrams,
    shipment: shipment && toShipmentDto(shipment),
  };
}

export function toTaskDto(detail: TaskDetail): TaskDto {
  const { task, order } = detail;
  return {
    ...toTaskSummaryDto(task),
    orderId: order.id,
    orderNumber: order.orderNumber,
    orderStatus: order.status,
    orderLocale: order.locale,
    barred: detail.barred,
    lines: detail.lines.map(toTaskLineDto),
    mismatchNote: detail.mismatchNote,
    packing: task.stage === FulfillmentStage.PACK ? toPackingDto(detail) : null,
  };
}

function toIssueDto(issue: FulfillmentIssue): IssueDto {
  const line = issue.orderItem!;
  return {
    id: issue.id,
    taskId: issue.taskId,
    orderItemId: issue.orderItemId,
    sku: line.sku,
    nameEn: line.productNameEn,
    nameUr: line.productNameUr,
    type: issue.type,
    quantity: issue.quantity,
    note: issue.note,
    reportedBy: issue.reporter?.fullName ?? null,
    status: issue.status,
    resolution: issue.resolution,
    resolutionNote: issue.resolutionNote,
    resolvedBy: issue.resolver?.fullName ?? null,
    resolvedAt: issue.resolvedAt?.toISOString() ?? null,
    createdAt: issue.createdAt.toISOString(),
  };
}

export function toOrderFulfillmentDto(found: OrderFulfillment): OrderFulfillmentDto {
  return {
    tasks: found.tasks.map(toTaskSummaryDto),
    issues: found.issues.map(toIssueDto),
    shipments: found.shipments.map(toShipmentDto),
  };
}
