import {
  ApartmentOutlined,
  AuditOutlined,
  CarOutlined,
  DropboxOutlined,
  HomeOutlined,
  InboxOutlined,
  MessageOutlined,
  PercentageOutlined,
  PhoneOutlined,
  ProfileOutlined,
  SafetyCertificateOutlined,
  SendOutlined,
  SettingOutlined,
  ShoppingOutlined,
  TagsOutlined,
  TeamOutlined,
  TruckOutlined,
} from '@ant-design/icons';
import { Permission } from '@storeapp/shared';
import { type ReactNode } from 'react';
import { STAGE_PERMISSIONS } from '@/features/fulfillment/stages';

export type AdminSection =
  | 'home'
  | 'orders'
  | 'fulfillment'
  | 'shipments'
  | 'products'
  | 'inventory'
  | 'categories'
  | 'attributes'
  | 'coupons'
  | 'shipping'
  | 'couriers'
  | 'phoneRisk'
  | 'staff'
  | 'roles'
  | 'messageTemplates'
  | 'settings'
  | 'auditLogs';

export interface AdminNavItem {
  key: AdminSection;
  /** Path without the locale prefix. */
  href: string;
  icon: ReactNode;
  /** Shown with any of these; none = every signed-in staff user. */
  any?: readonly Permission[];
}

const P = Permission;

/** The admin menu. Later phases add their sections here. */
export const ADMIN_NAV: readonly AdminNavItem[] = [
  { key: 'home', href: '/admin', icon: <HomeOutlined /> },
  { key: 'orders', href: '/admin/orders', icon: <ProfileOutlined />, any: [P.ORDERS_VIEW] },
  {
    key: 'fulfillment',
    href: '/admin/fulfillment',
    icon: <DropboxOutlined />,
    any: STAGE_PERMISSIONS,
  },
  {
    key: 'shipments',
    href: '/admin/shipments',
    icon: <SendOutlined />,
    any: [P.SHIPMENTS_VIEW],
  },
  {
    key: 'products',
    href: '/admin/catalog/products',
    icon: <ShoppingOutlined />,
    any: [P.CATALOG_VIEW],
  },
  {
    key: 'inventory',
    href: '/admin/inventory',
    icon: <InboxOutlined />,
    any: [P.INVENTORY_VIEW],
  },
  {
    key: 'categories',
    href: '/admin/catalog/categories',
    icon: <ApartmentOutlined />,
    any: [P.CATALOG_VIEW],
  },
  {
    key: 'attributes',
    href: '/admin/catalog/attributes',
    icon: <TagsOutlined />,
    any: [P.CATALOG_VIEW],
  },
  {
    key: 'coupons',
    href: '/admin/coupons',
    icon: <PercentageOutlined />,
    any: [P.COUPONS_MANAGE],
  },
  {
    key: 'shipping',
    href: '/admin/shipping',
    icon: <TruckOutlined />,
    any: [P.SHIPPING_MANAGE],
  },
  {
    key: 'couriers',
    href: '/admin/couriers',
    icon: <CarOutlined />,
    any: [P.COURIERS_COVERAGE],
  },
  {
    key: 'phoneRisk',
    href: '/admin/phone-risk',
    icon: <PhoneOutlined />,
    any: [P.RISK_MANAGE],
  },
  { key: 'staff', href: '/admin/staff', icon: <TeamOutlined />, any: [P.STAFF_MANAGE] },
  {
    key: 'roles',
    href: '/admin/roles',
    icon: <SafetyCertificateOutlined />,
    any: [P.ROLES_MANAGE],
  },
  {
    key: 'messageTemplates',
    href: '/admin/message-templates',
    icon: <MessageOutlined />,
    any: [P.TEMPLATES_MANAGE],
  },
  {
    key: 'settings',
    href: '/admin/settings',
    icon: <SettingOutlined />,
    any: [P.SHIPPING_MANAGE, P.COD_RULES, P.SETTINGS_STORE],
  },
  { key: 'auditLogs', href: '/admin/audit-logs', icon: <AuditOutlined />, any: [P.AUDIT_VIEW] },
];

/** The menu entry for a path without the locale (`/admin/staff/…` → staff). */
export function activeSection(path: string): AdminSection | undefined {
  const match = [...ADMIN_NAV]
    .filter((item) => item.href !== '/admin')
    .find((item) => path === item.href || path.startsWith(`${item.href}/`));
  if (match) return match.key;
  return path === '/admin' ? 'home' : undefined;
}
