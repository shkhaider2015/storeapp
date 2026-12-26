import { type Schema } from '@storeapp/api-client';
import { type FulfillmentStage } from '@storeapp/shared';
import { baseApi, unwrap } from '@/lib/api/base-api';
import { type AppDispatch } from '@/store/make-store';

export type Task = Schema<'TaskDto'>;
export type TaskLine = Schema<'TaskLineDto'>;
export type TaskSummary = Schema<'TaskSummaryDto'>;
export type QueueTask = Schema<'QueueTaskDto'>;
export type StageQueue = Schema<'StageQueueDto'>;
export type Booking = Schema<'BookingDto'>;
export type Assignee = Schema<'AssigneeDto'>;
export type OrderFulfillment = Schema<'OrderFulfillmentDto'>;
export type FulfillmentIssue = Schema<'IssueDto'>;

interface Lifecycle {
  dispatch: AppDispatch;
  queryFulfilled: Promise<{ data: Task }>;
}

/** The answer is the task as it is now: it replaces the one on the page. */
async function keepTask(_arg: unknown, { dispatch, queryFulfilled }: Lifecycle): Promise<void> {
  try {
    const { data } = await queryFulfilled;
    dispatch(fulfillmentApi.util.upsertQueryData('task', data.id, data));
  } catch {
    // Shown where the change was asked for.
  }
}

/** Also after a refusal: it means that somebody else changed the task. */
const moved = (_result: unknown, _error: unknown, { id }: { id: string }) => [
  { type: 'Task' as const, id },
  'TaskQueue' as const,
  'OrderFulfillment' as const,
  'AdminOrder' as const,
  'AdminOrderList' as const,
];

/** Warehouse work: docs/05-api.md "Fulfillment". */
export const fulfillmentApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    stageQueue: build.query<StageQueue, FulfillmentStage>({
      query: (stage) => `/admin/fulfillment/queues/${stage.toLowerCase()}`,
      transformResponse: unwrap<StageQueue>,
      providesTags: ['TaskQueue'],
    }),
    task: build.query<Task, string>({
      query: (id) => `/admin/fulfillment/tasks/${id}`,
      transformResponse: unwrap<Task>,
      providesTags: (_result, _error, id) => [{ type: 'Task', id }],
    }),
    claimTask: build.mutation<Task, { id: string }>({
      query: ({ id }) => ({ url: `/admin/fulfillment/tasks/${id}/claim`, method: 'POST' }),
      transformResponse: unwrap<Task>,
      onQueryStarted: keepTask,
      invalidatesTags: moved,
    }),
    // The answers of these two may be a task the caller cannot open any more.
    releaseTask: build.mutation<Task, { id: string }>({
      query: ({ id }) => ({ url: `/admin/fulfillment/tasks/${id}/release`, method: 'POST' }),
      transformResponse: unwrap<Task>,
      invalidatesTags: moved,
    }),
    assignTask: build.mutation<Task, { id: string; staffUserId: string }>({
      query: ({ id, ...body }) => ({
        url: `/admin/fulfillment/tasks/${id}/assign`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<Task>,
      invalidatesTags: moved,
    }),
    taskAssignees: build.query<Assignee[], string>({
      query: (id) => `/admin/fulfillment/tasks/${id}/assignees`,
      transformResponse: unwrap<Assignee[]>,
      providesTags: (_result, _error, id) => [{ type: 'Task', id }],
    }),
    /**
     * Shown at once: scans come faster than answers. The answer is not written back, for it
     * may be older than what was ticked since.
     */
    checkItem: build.mutation<
      Task,
      { id: string; itemId: string; quantityChecked: number; scannedValue?: string }
    >({
      query: ({ id, itemId, ...body }) => ({
        url: `/admin/fulfillment/tasks/${id}/items/${itemId}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: unwrap<Task>,
      onQueryStarted: ({ id, itemId, quantityChecked }, { dispatch }) => {
        dispatch(
          fulfillmentApi.util.updateQueryData('task', id, (task) => {
            const line = task.lines.find((l) => l.itemId === itemId);
            if (line) line.quantityChecked = quantityChecked;
          }),
        );
      },
      invalidatesTags: (_result, error, { id }) => (error ? [{ type: 'Task', id }] : []),
    }),
    reportIssue: build.mutation<Task, { id: string; itemId: string } & Schema<'ReportIssueDto'>>({
      query: ({ id, itemId, ...body }) => ({
        url: `/admin/fulfillment/tasks/${id}/items/${itemId}/issue`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<Task>,
      onQueryStarted: keepTask,
      invalidatesTags: moved,
    }),
    completeTask: build.mutation<Task, { id: string }>({
      query: ({ id }) => ({ url: `/admin/fulfillment/tasks/${id}/complete`, method: 'POST' }),
      transformResponse: unwrap<Task>,
      invalidatesTags: moved,
    }),
    reportMismatch: build.mutation<Task, { id: string } & Schema<'MismatchDto'>>({
      query: ({ id, ...body }) => ({
        url: `/admin/fulfillment/tasks/${id}/mismatch`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<Task>,
      invalidatesTags: moved,
    }),
    taskBooking: build.query<Booking, string>({
      query: (id) => `/admin/fulfillment/tasks/${id}/booking`,
      transformResponse: unwrap<Booking>,
      providesTags: (_result, _error, id) => [{ type: 'Task', id }],
    }),
    packTask: build.mutation<Booking, { id: string } & Schema<'PackagesDto'>>({
      query: ({ id, ...body }) => ({
        url: `/admin/fulfillment/tasks/${id}/packages`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<Booking>,
      onQueryStarted: async ({ id }, { dispatch, queryFulfilled }) => {
        try {
          const { data } = await queryFulfilled;
          dispatch(fulfillmentApi.util.upsertQueryData('taskBooking', id, data));
        } catch {
          // Shown above the form.
        }
      },
      invalidatesTags: ['Shipment', 'OrderFulfillment', 'AdminOrderList'],
    }),
    readyTask: build.mutation<Task, { id: string }>({
      query: ({ id }) => ({ url: `/admin/fulfillment/tasks/${id}/ready`, method: 'POST' }),
      transformResponse: unwrap<Task>,
      invalidatesTags: moved,
    }),
    orderFulfillment: build.query<OrderFulfillment, string>({
      query: (orderId) => `/admin/orders/${orderId}/fulfillment`,
      transformResponse: unwrap<OrderFulfillment>,
      // Everything that changes the order can change this too.
      providesTags: (_result, _error, id) => ['OrderFulfillment', { type: 'AdminOrder', id }],
    }),
    resolveIssue: build.mutation<
      OrderFulfillment,
      { orderId: string; issueId: string } & Schema<'ResolveIssueDto'>
    >({
      query: ({ orderId, issueId, ...body }) => ({
        url: `/admin/orders/${orderId}/issues/${issueId}/resolve`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<OrderFulfillment>,
      invalidatesTags: (result, _error, { orderId }) =>
        result ? [{ type: 'AdminOrder', id: orderId }, 'AdminOrderList', 'OrderFulfillment'] : [],
    }),
  }),
});

export const {
  useStageQueueQuery,
  useTaskQuery,
  useClaimTaskMutation,
  useReleaseTaskMutation,
  useAssignTaskMutation,
  useTaskAssigneesQuery,
  useCheckItemMutation,
  useReportIssueMutation,
  useCompleteTaskMutation,
  useReportMismatchMutation,
  useTaskBookingQuery,
  usePackTaskMutation,
  useReadyTaskMutation,
  useOrderFulfillmentQuery,
  useResolveIssueMutation,
} = fulfillmentApi;
