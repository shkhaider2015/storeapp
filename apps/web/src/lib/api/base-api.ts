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
  ],
  endpoints: () => ({}),
});

/** The API's success envelope. */
export interface Envelope<T, M = undefined> {
  data: T;
  meta: M;
}

export const unwrap = <T>(response: Envelope<T, unknown>): T => response.data;
