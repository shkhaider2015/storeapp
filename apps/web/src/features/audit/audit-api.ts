import { type operations, type Schema } from '@storeapp/api-client';
import { Limits } from '@storeapp/shared';
import { API_BASE } from '@/lib/api/base-query';
import { baseApi, type Envelope } from '@/lib/api/base-api';

export type AuditLogSummary = Schema<'AuditLogSummaryDto'>;
export type AuditLogDetail = Schema<'AuditLogDetailDto'>;
export type AuditLogQuery = NonNullable<
  operations['AdminAuditLogsController_list']['parameters']['query']
>;
export type AuditFilters = Omit<AuditLogQuery, 'cursor' | 'limit'>;
export interface AuditPage {
  items: AuditLogSummary[];
  nextCursor: string | null;
}

/** Audit log viewer (SUPER_ADMIN, `audit.view` / `audit.export`). */
export const auditApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** Cursor pages: `fetchNextPage()` loads the next one while there is a nextCursor. */
    auditLogs: build.infiniteQuery<AuditPage, AuditFilters, string>({
      infiniteQueryOptions: {
        // '' = the first page (no cursor).
        initialPageParam: '',
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      },
      query: ({ queryArg, pageParam }) => ({
        url: '/admin/audit-logs',
        params: {
          ...queryArg,
          limit: Limits.AUDIT_PAGE_SIZE_DEFAULT,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      }),
      transformResponse: (r: Envelope<AuditLogSummary[], { nextCursor: string | null }>) => ({
        items: r.data,
        nextCursor: r.meta.nextCursor,
      }),
      providesTags: ['AuditLog'],
    }),
    auditLog: build.query<AuditLogDetail, string>({
      query: (id) => `/admin/audit-logs/${id}`,
      transformResponse: (r: Envelope<AuditLogDetail>) => r.data,
    }),
  }),
});

export const { useAuditLogsInfiniteQuery, useAuditLogQuery } = auditApi;

/** The CSV export URL for the current filters (a plain download; GET needs no CSRF). */
export function auditExportUrl(filters: AuditFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  }
  const query = params.toString();
  return `${API_BASE}/admin/audit-logs/export${query ? `?${query}` : ''}`;
}
