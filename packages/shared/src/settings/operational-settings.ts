import { OrderStatus } from '../enums/statuses';
import { Permission } from '../permissions/permissions';

const { SHIPPING_MANAGE, COD_RULES } = Permission;

/**
 * Operational store settings (`PATCH /admin/settings/operational`) and the permissions
 * that may edit each one: a field is editable with any listed permission
 * (docs/04-permissions.md "Settings › Operational"). Brand, theme, timers and analytics
 * IDs are store settings, SUPER_ADMIN only (`settings.store`).
 */
export const OPERATIONAL_SETTING_PERMISSIONS = {
  defaultShippingFee: [SHIPPING_MANAGE],
  freeShippingThreshold: [SHIPPING_MANAGE],
  maxDeliveryAttempts: [SHIPPING_MANAGE],
  codEnabled: [COD_RULES],
  codFee: [COD_RULES],
  codMaxOrderValue: [COD_RULES],
  codAutoCancelHours: [COD_RULES],
  codReviewOrderValue: [COD_RULES],
  returnWindowDays: [SHIPPING_MANAGE, COD_RULES],
  lowStockDefault: [SHIPPING_MANAGE, COD_RULES],
  stageSlaMinutes: [SHIPPING_MANAGE, COD_RULES],
} as const satisfies Record<string, readonly Permission[]>;

export type OperationalSettingField = keyof typeof OPERATIONAL_SETTING_PERMISSIONS;

export const OPERATIONAL_SETTING_FIELDS = Object.keys(
  OPERATIONAL_SETTING_PERMISSIONS,
) as OperationalSettingField[];

/** Operational fields the holder of `permissions` may see and edit. */
export function editableOperationalSettings(
  permissions: Iterable<string>,
): OperationalSettingField[] {
  const held = new Set(permissions);
  return OPERATIONAL_SETTING_FIELDS.filter((field) =>
    OPERATIONAL_SETTING_PERMISSIONS[field].some((p) => held.has(p)),
  );
}

/**
 * Order statuses that may have an SLA in `stageSlaMinutes` (minutes an order may stay
 * there before the dashboard shows it as stuck): the stages staff act on.
 */
export const SLA_ORDER_STATUSES = [
  OrderStatus.PENDING_CONFIRMATION,
  OrderStatus.CONFIRMED,
  OrderStatus.PICKING,
  OrderStatus.PICKED,
  OrderStatus.VERIFYING,
  OrderStatus.VERIFIED,
  OrderStatus.PACKING,
  OrderStatus.READY_FOR_COURIER,
  OrderStatus.DELIVERY_FAILED,
  OrderStatus.ON_HOLD,
] as const satisfies readonly OrderStatus[];

export type SlaOrderStatus = (typeof SLA_ORDER_STATUSES)[number];

export function isSlaOrderStatus(value: string): value is SlaOrderStatus {
  return (SLA_ORDER_STATUSES as readonly string[]).includes(value);
}
