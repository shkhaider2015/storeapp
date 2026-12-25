/**
 * Permission codes (docs/04-permissions.md). The API guards admin endpoints with them,
 * the web uses them to show menus and buttons, and the seed writes them into the
 * `permissions` table. Codes are never renamed; add new ones here.
 */
export const Permission = {
  DASHBOARD_VIEW: 'dashboard.view',
  REPORTS_VIEW: 'reports.view',

  CATALOG_VIEW: 'catalog.view',
  CATALOG_MANAGE: 'catalog.manage',
  CATALOG_IMPORT_EXPORT: 'catalog.import_export',
  INVENTORY_VIEW: 'inventory.view',
  INVENTORY_ADJUST: 'inventory.adjust',

  ORDERS_VIEW: 'orders.view',
  ORDERS_CONFIRM: 'orders.confirm',
  ORDERS_CONFIRM_FLAGGED: 'orders.confirm_flagged',
  ORDERS_EDIT: 'orders.edit',
  ORDERS_EDIT_DISCOUNT: 'orders.edit_discount',
  ORDERS_CANCEL: 'orders.cancel',
  ORDERS_HOLD: 'orders.hold',
  ORDERS_ASSIGN_TASKS: 'orders.assign_tasks',

  FULFILLMENT_PICK: 'fulfillment.pick',
  FULFILLMENT_VERIFY: 'fulfillment.verify',
  FULFILLMENT_PACK: 'fulfillment.pack',
  FULFILLMENT_HANDOVER: 'fulfillment.handover',

  SHIPMENTS_VIEW: 'shipments.view',
  SHIPMENTS_MANAGE: 'shipments.manage',
  SHIPMENTS_DELIVERY_DECISIONS: 'shipments.delivery_decisions',
  SHIPPING_MANAGE: 'shipping.manage',
  COURIERS_COVERAGE: 'couriers.coverage',
  COURIERS_CONFIG: 'couriers.config',

  PAYMENTS_VIEW: 'payments.view',
  PAYMENTS_COD_OVERRIDE: 'payments.cod_override',
  COD_RECONCILE: 'cod.reconcile',
  COD_RULES: 'cod.rules',
  RISK_MANAGE: 'risk.manage',

  RETURNS_VIEW: 'returns.view',
  RETURNS_MANAGE: 'returns.manage',
  RETURNS_RECEIVE: 'returns.receive',
  REFUNDS_MANAGE: 'refunds.manage',

  COUPONS_MANAGE: 'coupons.manage',
  CONTENT_MANAGE: 'content.manage',
  CUSTOMERS_VIEW: 'customers.view',
  CUSTOMERS_MANAGE: 'customers.manage',

  STAFF_MANAGE: 'staff.manage',
  ROLES_MANAGE: 'roles.manage',
  SETTINGS_STORE: 'settings.store',
  TEMPLATES_MANAGE: 'templates.manage',
  INTEGRATIONS_VIEW: 'integrations.view',
  AUDIT_VIEW: 'audit.view',
  AUDIT_EXPORT: 'audit.export',
  SYSTEM_VIEW: 'system.view',
} as const;

export type Permission = (typeof Permission)[keyof typeof Permission];

export const PermissionGroup = {
  DASHBOARD: 'dashboard',
  CATALOG: 'catalog',
  ORDERS: 'orders',
  FULFILLMENT: 'fulfillment',
  SHIPPING: 'shipping',
  PAYMENTS: 'payments',
  RETURNS: 'returns',
  MARKETING: 'marketing',
  SUPER_ADMIN: 'super_admin',
} as const;

export type PermissionGroup = (typeof PermissionGroup)[keyof typeof PermissionGroup];

export interface PermissionDefinition {
  code: Permission;
  group: PermissionGroup;
  /** English description for the seed and the roles screen; the web translates by code. */
  description: string;
  /** SUPER_ADMIN only: can never be granted to another role (CLAUDE.md rule 12). */
  superAdminOnly: boolean;
}

const P = Permission;
const G = PermissionGroup;

function define(
  group: PermissionGroup,
  entries: [Permission, string][],
  superAdminOnly = false,
): PermissionDefinition[] {
  return entries.map(([code, description]) => ({ code, group, description, superAdminOnly }));
}

/** The permission catalogue, in display order. */
export const PERMISSION_DEFINITIONS: readonly PermissionDefinition[] = [
  ...define(G.DASHBOARD, [
    [P.DASHBOARD_VIEW, 'Dashboard: orders by status, revenue, low stock, stuck orders'],
    [P.REPORTS_VIEW, 'Sales, COD and returns reports, CSV export'],
  ]),
  ...define(G.CATALOG, [
    [P.CATALOG_VIEW, 'View categories, attributes and products'],
    [P.CATALOG_MANAGE, 'Create, edit, delete and publish catalog items'],
    [P.CATALOG_IMPORT_EXPORT, 'Bulk CSV import and export'],
    [P.INVENTORY_VIEW, 'Stock levels and movement history'],
    [P.INVENTORY_ADJUST, 'Manual stock adjustments and write-offs'],
  ]),
  ...define(G.ORDERS, [
    [P.ORDERS_VIEW, 'Order list and full detail, including customer details'],
    [P.ORDERS_CONFIRM, 'Confirm orders and select the courier'],
    [P.ORDERS_CONFIRM_FLAGGED, 'Confirm orders flagged by risk rules'],
    [P.ORDERS_EDIT, 'Edit contact, address, items and shipping fee'],
    [P.ORDERS_EDIT_DISCOUNT, 'Change or remove discounts on an order'],
    [P.ORDERS_CANCEL, 'Cancel orders before handover'],
    [P.ORDERS_HOLD, 'Put orders on hold and resolve fulfillment issues'],
    [P.ORDERS_ASSIGN_TASKS, 'Assign and release fulfillment tasks'],
  ]),
  ...define(G.FULFILLMENT, [
    [P.FULFILLMENT_PICK, 'Picking queue: claim, tick items, report issues'],
    [P.FULFILLMENT_VERIFY, 'Verification queue: claim, verify or report a mismatch'],
    [P.FULFILLMENT_PACK, 'Packing queue: package details, booking, labels, ready for courier'],
    [P.FULFILLMENT_HANDOVER, 'Pickup manifests, scan parcels, hand over to the courier'],
  ]),
  ...define(G.SHIPPING, [
    [P.SHIPMENTS_VIEW, 'Shipments, tracking, failed bookings and deliveries'],
    [P.SHIPMENTS_MANAGE, 'Retry, cancel or rebook bookings; change courier before booking'],
    [P.SHIPMENTS_DELIVERY_DECISIONS, 'Re-attempt, return to origin or re-dispatch'],
    [P.SHIPPING_MANAGE, 'Shipping zones, city fees, free-shipping threshold'],
    [P.COURIERS_COVERAGE, 'Courier city overrides and city sync'],
  ]),
  ...define(G.PAYMENTS, [
    [P.PAYMENTS_VIEW, 'Payment attempts and transaction logs'],
    [P.PAYMENTS_COD_OVERRIDE, 'Manually set COD collected or settled'],
    [P.COD_RECONCILE, 'Courier settlements and reconciliation report'],
    [P.COD_RULES, 'COD availability, fee and maximum order value'],
    [P.RISK_MANAGE, 'Block or flag phone numbers, risk history'],
  ]),
  ...define(G.RETURNS, [
    [P.RETURNS_VIEW, 'Return requests list and detail'],
    [P.RETURNS_MANAGE, 'Approve or reject returns, book reverse pickups'],
    [P.RETURNS_RECEIVE, 'Receive and inspect returned goods'],
    [P.REFUNDS_MANAGE, 'Create and complete refunds'],
  ]),
  ...define(G.MARKETING, [
    [P.COUPONS_MANAGE, 'Coupons and redemptions'],
    [P.CONTENT_MANAGE, 'Content pages and banners'],
    [P.CUSTOMERS_VIEW, 'Customer list and detail, their orders'],
    [P.CUSTOMERS_MANAGE, 'Suspend and reactivate customers'],
  ]),
  ...define(
    G.SUPER_ADMIN,
    [
      [P.COURIERS_CONFIG, 'Courier activation, status mappings, tracking URL templates'],
      [P.STAFF_MANAGE, 'Create, edit and deactivate staff; assign roles'],
      [P.ROLES_MANAGE, 'Create and edit roles'],
      [P.SETTINGS_STORE, 'Brand, theme, contact info, order numbers, timers, analytics IDs'],
      [P.TEMPLATES_MANAGE, 'SMS, WhatsApp and email templates'],
      [P.INTEGRATIONS_VIEW, 'Integration status (never credentials)'],
      [P.AUDIT_VIEW, 'Audit log viewer'],
      [P.AUDIT_EXPORT, 'Audit log CSV export'],
      [P.SYSTEM_VIEW, 'Queue health and failed jobs'],
    ],
    true,
  ),
];

export const ALL_PERMISSIONS: readonly Permission[] = PERMISSION_DEFINITIONS.map((p) => p.code);

/** Permissions only SUPER_ADMIN holds; no other role may be granted them. */
export const SUPER_ADMIN_ONLY_PERMISSIONS: ReadonlySet<Permission> = new Set(
  PERMISSION_DEFINITIONS.filter((p) => p.superAdminOnly).map((p) => p.code),
);

export function isPermission(value: string): value is Permission {
  return (ALL_PERMISSIONS as readonly string[]).includes(value);
}

/** True when the permission may be granted to a role other than SUPER_ADMIN. */
export function isGrantablePermission(value: string): value is Permission {
  return isPermission(value) && !SUPER_ADMIN_ONLY_PERMISSIONS.has(value);
}

/** True when `held` includes every permission in `required`. */
export function hasAllPermissions(
  held: Iterable<string>,
  required: readonly Permission[],
): boolean {
  const set = held instanceof Set ? (held as Set<string>) : new Set(held);
  return required.every((p) => set.has(p));
}

/** True when `held` includes at least one permission in `required`. */
export function hasAnyPermission(held: Iterable<string>, required: readonly Permission[]): boolean {
  const set = held instanceof Set ? (held as Set<string>) : new Set(held);
  return required.some((p) => set.has(p));
}
