import { OrderStatus } from '../enums/statuses';
import { Permission } from '../permissions/permissions';

/** Picking, verifying and packing (docs/03-state-machines.md §3, docs/11-workflows.md §5). */

/** `fulfillment_tasks.stage`. */
export const FulfillmentStage = { PICK: 'PICK', VERIFY: 'VERIFY', PACK: 'PACK' } as const;
export type FulfillmentStage = (typeof FulfillmentStage)[keyof typeof FulfillmentStage];

export interface StageRules {
  /** Works on tasks of the stage. */
  permission: Permission;
  /** The order waits for somebody to claim it. */
  waiting: OrderStatus;
  /** Somebody is working on it. */
  working: OrderStatus;
  /** Events of the order machine. */
  claim: string;
  release: string;
  complete: string;
  /** From ON_HOLD back to `working`. */
  resume: string;
}

/** A task and its order always move together: this table says how. */
export const STAGE_RULES: Readonly<Record<FulfillmentStage, StageRules>> = {
  PICK: {
    permission: Permission.FULFILLMENT_PICK,
    waiting: OrderStatus.CONFIRMED,
    working: OrderStatus.PICKING,
    claim: 'CLAIM_PICK',
    release: 'RELEASE_PICK',
    complete: 'COMPLETE_PICK',
    resume: 'RESUME_PICK',
  },
  VERIFY: {
    permission: Permission.FULFILLMENT_VERIFY,
    waiting: OrderStatus.PICKED,
    working: OrderStatus.VERIFYING,
    claim: 'CLAIM_VERIFY',
    release: 'RELEASE_VERIFY',
    complete: 'COMPLETE_VERIFY',
    resume: 'RESUME_VERIFY',
  },
  PACK: {
    permission: Permission.FULFILLMENT_PACK,
    waiting: OrderStatus.VERIFIED,
    working: OrderStatus.PACKING,
    claim: 'CLAIM_PACK',
    release: 'RELEASE_PACK',
    complete: 'COMPLETE_PACK',
    resume: 'RESUME_PACK',
  },
};

/** What is wrong with a line (`fulfillment_task_items.issue`). */
export const TaskItemIssue = {
  OUT_OF_STOCK: 'OUT_OF_STOCK',
  DAMAGED: 'DAMAGED',
  MISMATCH_WRONG_ITEM: 'MISMATCH_WRONG_ITEM',
  MISMATCH_QTY: 'MISMATCH_QTY',
  MISSING: 'MISSING',
} as const;
export type TaskItemIssue = (typeof TaskItemIssue)[keyof typeof TaskItemIssue];

/** Why a verifier sends an order back to be picked again. */
export const MISMATCH_REASONS = [
  TaskItemIssue.MISMATCH_WRONG_ITEM,
  TaskItemIssue.MISMATCH_QTY,
  TaskItemIssue.MISSING,
  TaskItemIssue.DAMAGED,
] as const;
export type MismatchReason = (typeof MISMATCH_REASONS)[number];

/** What a picker reports when a line cannot be picked (`fulfillment_issues.type`). */
export const PICK_ISSUE_TYPES = [TaskItemIssue.OUT_OF_STOCK, TaskItemIssue.DAMAGED] as const;
export type PickIssueType = (typeof PICK_ISSUE_TYPES)[number];

export const FulfillmentIssueStatus = { OPEN: 'OPEN', RESOLVED: 'RESOLVED' } as const;
export type FulfillmentIssueStatus =
  (typeof FulfillmentIssueStatus)[keyof typeof FulfillmentIssueStatus];

/** `fulfillment_issues.resolution`. */
export const IssueResolution = {
  /** It was there after all. */
  FOUND: 'FOUND',
  /** Another variant instead, agreed with the customer. */
  SUBSTITUTED: 'SUBSTITUTED',
  LINE_CANCELLED: 'LINE_CANCELLED',
  /** Not solved yet: the order stays on hold, the issue stays open. */
  WAIT_FOR_RESTOCK: 'WAIT_FOR_RESTOCK',
  ORDER_CANCELLED: 'ORDER_CANCELLED',
  /** A damaged unit was written off and another one taken from stock: nobody had to decide. */
  REPLACED_FROM_STOCK: 'REPLACED_FROM_STOCK',
} as const;
export type IssueResolution = (typeof IssueResolution)[keyof typeof IssueResolution];

/** What ADMIN can choose. */
export const ADMIN_ISSUE_RESOLUTIONS = [
  IssueResolution.FOUND,
  IssueResolution.SUBSTITUTED,
  IssueResolution.LINE_CANCELLED,
  IssueResolution.WAIT_FOR_RESTOCK,
  IssueResolution.ORDER_CANCELLED,
] as const;
export type AdminIssueResolution = (typeof ADMIN_ISSUE_RESOLUTIONS)[number];

/** What a resolution needs besides `orders.hold`: it edits or cancels the order. */
export const ISSUE_RESOLUTION_PERMISSION: Readonly<
  Partial<Record<AdminIssueResolution, Permission>>
> = {
  SUBSTITUTED: Permission.ORDERS_EDIT,
  LINE_CANCELLED: Permission.ORDERS_EDIT,
  ORDER_CANCELLED: Permission.ORDERS_CANCEL,
};

/** `shipments.direction`. REVERSE is a customer's return being picked up. */
export const ShipmentDirection = { FORWARD: 'FORWARD', REVERSE: 'REVERSE' } as const;
export type ShipmentDirection = (typeof ShipmentDirection)[keyof typeof ShipmentDirection];

/** Printed papers of an order. */
export const OrderDocument = { INVOICE: 'invoice', PACKING_SLIP: 'packing-slip' } as const;
export type OrderDocument = (typeof OrderDocument)[keyof typeof OrderDocument];

export const FulfillmentLimits = {
  NOTE_MAX: 500,
  /** SKU or barcode as a scanner types it. */
  SCAN_MAX: 64,
  /** Parcels of one booking. */
  PACKAGES_MAX: 10,
  PACKAGE_WEIGHT_GRAMS_MAX: 50_000,
  PACKAGE_SIDE_CM_MAX: 200,
  /** Waiting tasks shown at once, the oldest first. */
  QUEUE_MAX: 100,
} as const;

/** Compares a scan with the codes of a line: scanners and people differ in case and spaces. */
export function matchesScan(
  scanned: string,
  codes: { sku: string; barcode: string | null },
): boolean {
  const code = scanned.trim().toUpperCase();
  return code !== '' && [codes.sku, codes.barcode].some((known) => known?.toUpperCase() === code);
}

/** Every unit of every line was checked. */
export function isChecklistComplete(
  items: readonly { quantityExpected: number; quantityChecked: number }[],
): boolean {
  return items.length > 0 && items.every((i) => i.quantityChecked === i.quantityExpected);
}
