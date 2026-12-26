import { type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';
import { type AppDispatch } from '@/store/make-store';

export type AdminOrder = Schema<'AdminOrderDto'>;
export type AdminOrderLine = Schema<'AdminOrderLineDto'>;
export type AdminOrderSummary = Schema<'AdminOrderSummaryDto'>;
export type AdminOrderSearch = Schema<'AdminOrderSearchDto'>;
export type AdminTimelineEntry = Schema<'AdminTimelineEntryDto'>;
export type QueueCounts = Schema<'QueueCountsDto'>;
export type CourierOption = Schema<'CourierOptionDto'>;
export type OrderEditRequest = Schema<'OrderEditRequestDto'>;
export type OrderEditPreview = Schema<'OrderEditPreviewDto'>;
export type OrderNote = Schema<'OrderNoteDto'>;

interface Lifecycle {
  dispatch: AppDispatch;
  queryFulfilled: Promise<{ data: AdminOrder }>;
}

/** Every change answers with the whole order: it replaces the one on the page at once. */
async function keepOrder(_arg: unknown, { dispatch, queryFulfilled }: Lifecycle): Promise<void> {
  try {
    const { data } = await queryFulfilled;
    dispatch(adminOrdersApi.util.upsertQueryData('adminOrder', data.id, data));
  } catch {
    // Shown where the change was asked for.
  }
}

/** Not after a refused change: the form keeps its message. */
const changed = (result: unknown, _error: unknown, arg: { id: string }) =>
  result ? [{ type: 'AdminOrder' as const, id: arg.id }, { type: 'AdminOrderList' as const }] : [];

/** Order administration (`orders.*`): docs/05-api.md "Orders". */
export const adminOrdersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // A POST: the search may be a phone number, which stays out of addresses.
    adminOrders: build.query<{ items: AdminOrderSummary[]; meta: PageMeta }, AdminOrderSearch>({
      query: (body) => ({ url: '/admin/orders/search', method: 'POST', body }),
      transformResponse: ({ data, meta }: Envelope<AdminOrderSummary[], PageMeta>) => ({
        items: data,
        meta,
      }),
      providesTags: [{ type: 'AdminOrderList' }],
    }),
    orderQueueCounts: build.query<QueueCounts, void>({
      query: () => '/admin/orders/queue-counts',
      transformResponse: unwrap<QueueCounts>,
      providesTags: [{ type: 'AdminOrderList' }],
    }),
    adminOrder: build.query<AdminOrder, string>({
      query: (id) => `/admin/orders/${id}`,
      transformResponse: unwrap<AdminOrder>,
      providesTags: (_result, _error, id) => [{ type: 'AdminOrder', id }],
    }),
    orderTimeline: build.query<AdminTimelineEntry[], string>({
      query: (id) => `/admin/orders/${id}/timeline`,
      transformResponse: unwrap<AdminTimelineEntry[]>,
      providesTags: (_result, _error, id) => [{ type: 'AdminOrder', id }],
    }),
    courierOptions: build.query<CourierOption[], string>({
      query: (id) => `/admin/orders/${id}/courier-options`,
      transformResponse: unwrap<CourierOption[]>,
      providesTags: (_result, _error, id) => [{ type: 'AdminOrder', id }, 'Coverage'],
    }),
    confirmOrder: build.mutation<AdminOrder, { id: string } & Schema<'ConfirmOrderDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/orders/${id}/confirm`, method: 'POST', body }),
      transformResponse: unwrap<AdminOrder>,
      onQueryStarted: keepOrder,
      invalidatesTags: changed,
    }),
    // Writes nothing, so it invalidates nothing.
    previewOrderEdit: build.mutation<OrderEditPreview, { id: string; body: OrderEditRequest }>({
      query: ({ id, body }) => ({ url: `/admin/orders/${id}/edit-preview`, method: 'POST', body }),
      transformResponse: unwrap<OrderEditPreview>,
    }),
    editOrder: build.mutation<AdminOrder, { id: string; body: Schema<'EditOrderDto'> }>({
      query: ({ id, body }) => ({ url: `/admin/orders/${id}`, method: 'PATCH', body }),
      transformResponse: unwrap<AdminOrder>,
      onQueryStarted: keepOrder,
      invalidatesTags: changed,
    }),
    cancelAdminOrder: build.mutation<AdminOrder, { id: string } & Schema<'AdminCancelOrderDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/orders/${id}/cancel`, method: 'POST', body }),
      transformResponse: unwrap<AdminOrder>,
      onQueryStarted: keepOrder,
      invalidatesTags: changed,
    }),
    holdOrder: build.mutation<AdminOrder, { id: string } & Schema<'HoldOrderDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/orders/${id}/hold`, method: 'POST', body }),
      transformResponse: unwrap<AdminOrder>,
      onQueryStarted: keepOrder,
      invalidatesTags: changed,
    }),
    releaseHold: build.mutation<AdminOrder, { id: string } & Schema<'ReleaseHoldDto'>>({
      query: ({ id, ...body }) => ({
        url: `/admin/orders/${id}/release-hold`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<AdminOrder>,
      onQueryStarted: keepOrder,
      invalidatesTags: changed,
    }),
    addOrderNote: build.mutation<OrderNote, { id: string } & Schema<'AddOrderNoteDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/orders/${id}/notes`, method: 'POST', body }),
      transformResponse: unwrap<OrderNote>,
      invalidatesTags: (result, _error, { id }) => (result ? [{ type: 'AdminOrder', id }] : []),
    }),
    resendTracking: build.mutation<null, { id: string }>({
      query: ({ id }) => ({ url: `/admin/orders/${id}/resend-tracking`, method: 'POST' }),
      transformResponse: () => null,
    }),
  }),
});

export const {
  useAdminOrdersQuery,
  useOrderQueueCountsQuery,
  useAdminOrderQuery,
  useOrderTimelineQuery,
  useCourierOptionsQuery,
  useConfirmOrderMutation,
  usePreviewOrderEditMutation,
  useEditOrderMutation,
  useCancelAdminOrderMutation,
  useHoldOrderMutation,
  useReleaseHoldMutation,
  useAddOrderNoteMutation,
  useResendTrackingMutation,
} = adminOrdersApi;
