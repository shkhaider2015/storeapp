/** Stock rules shared by the API and the admin forms (docs/02-data-model.md §5). */

export const InventoryMovementType = {
  /** Opening stock of a new variant. */
  INITIAL: 'INITIAL',
  IMPORT: 'IMPORT',
  SALE: 'SALE',
  CANCELLATION_RELEASE: 'CANCELLATION_RELEASE',
  ORDER_EDIT: 'ORDER_EDIT',
  RETURN_RESTOCK: 'RETURN_RESTOCK',
  DAMAGED_WRITE_OFF: 'DAMAGED_WRITE_OFF',
  MANUAL_ADJUSTMENT: 'MANUAL_ADJUSTMENT',
  EXCHANGE_OUT: 'EXCHANGE_OUT',
} as const;
export type InventoryMovementType =
  (typeof InventoryMovementType)[keyof typeof InventoryMovementType];

/** Movements staff post by hand. They always need a reason. */
export const MANUAL_MOVEMENT_TYPES = [
  InventoryMovementType.MANUAL_ADJUSTMENT,
  InventoryMovementType.DAMAGED_WRITE_OFF,
] as const;
export type ManualMovementType = (typeof MANUAL_MOVEMENT_TYPES)[number];

/** What caused a movement (`inventory_movements.reference_type`). */
export const InventoryReferenceType = {
  ORDER: 'ORDER',
  RETURN: 'RETURN',
  IMPORT_JOB: 'IMPORT_JOB',
} as const;
export type InventoryReferenceType =
  (typeof InventoryReferenceType)[keyof typeof InventoryReferenceType];

/** Stock filter of the product and inventory lists. */
export const StockLevel = {
  IN_STOCK: 'IN_STOCK',
  /** At or below the low-stock level, but not sold out. */
  LOW: 'LOW',
  OUT: 'OUT',
} as const;
export type StockLevel = (typeof StockLevel)[keyof typeof StockLevel];

/** `threshold` is the variant's own low-stock level; null = the store's default. */
export function stockLevel(
  stock: number,
  threshold: number | null,
  storeDefault: number,
): StockLevel {
  if (stock <= 0) return StockLevel.OUT;
  return stock <= (threshold ?? storeDefault) ? StockLevel.LOW : StockLevel.IN_STOCK;
}

export const InventoryLimits = {
  /** One movement, and the stock of one variant. */
  QUANTITY_MAX: 1_000_000,
  REASON_MAX: 300,
} as const;
