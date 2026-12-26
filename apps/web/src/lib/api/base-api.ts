import { createApi } from '@reduxjs/toolkit/query/react';
import { baseQuery } from './base-query';

/**
 * The one RTK Query API; each feature adds its endpoints with injectEndpoints
 * (features/<domain>/*-api.ts).
 */
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: [
    'Me',
    'Staff',
    'Role',
    'Permission',
    'Settings',
    'AuditLog',
    'Category',
    'CategoryAttributes',
    'Attribute',
    'AttributeValue',
    'Product',
    'Inventory',
    'Customer',
    'Address',
    'MessageTemplate',
    'Cart',
    'Quote',
    'Order',
    'OrderList',
    'PhoneRisk',
    'Coupon',
    'ShippingZone',
    'City',
    'AdminOrder',
    'AdminOrderList',
    'Courier',
    'Coverage',
    'TaskQueue',
    'Task',
    'OrderFulfillment',
    'Shipment',
  ],
  endpoints: () => ({}),
});

/** The API's success envelope. */
export interface Envelope<T, M = undefined> {
  data: T;
  meta: M;
}

/** `meta` of a numbered page. */
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export const unwrap = <T>(response: Envelope<T, unknown>): T => response.data;
