import { type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';
import { type AppDispatch } from '@/store/make-store';

export type Order = Schema<'CustomerOrderDto'>;
export type OrderLine = Schema<'OrderLineDto'>;
export type OrderSummary = Schema<'OrderSummaryDto'>;
export type TrackedOrder = Schema<'TrackedOrderDto'>;

const pathOf = (orderNumber: string) => `/store/orders/${encodeURIComponent(orderNumber)}`;

interface Lifecycle {
  dispatch: AppDispatch;
  queryFulfilled: Promise<{ data: Order }>;
}

/** Every change answers with the whole order: it replaces the one on the page. */
async function keepOrder(_arg: unknown, { dispatch, queryFulfilled }: Lifecycle): Promise<void> {
  try {
    const { data } = await queryFulfilled;
    dispatch(ordersApi.util.upsertQueryData('order', data.orderNumber, data));
  } catch {
    // Shown where the change was asked for.
  }
}

/** The orders of this browser or customer (/store/orders, /account/orders), and tracking. */
export const ordersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    order: build.query<Order, string>({
      query: pathOf,
      transformResponse: unwrap<Order>,
      providesTags: ['Order'],
    }),
    accountOrders: build.query<{ items: OrderSummary[]; meta: PageMeta }, number>({
      query: (page) => ({ url: '/account/orders', params: { page } }),
      transformResponse: ({ data, meta }: Envelope<OrderSummary[], PageMeta>) => ({
        items: data,
        meta,
      }),
      providesTags: ['OrderList'],
    }),
    /** Another try: answers with the gateway's page. */
    payOrder: build.mutation<Schema<'PaymentPageDto'>, string>({
      query: (orderNumber) => ({ url: `${pathOf(orderNumber)}/payments`, method: 'POST' }),
      transformResponse: unwrap<Schema<'PaymentPageDto'>>,
      invalidatesTags: (_result, error) => (error ? ['Order'] : []),
    }),
    /** Asks the gateway how the last payment went. */
    verifyPayment: build.mutation<Order, string>({
      query: (orderNumber) => ({ url: `${pathOf(orderNumber)}/payments/verify`, method: 'POST' }),
      transformResponse: unwrap<Order>,
      onQueryStarted: keepOrder,
      invalidatesTags: ['OrderList'],
    }),
    switchToCod: build.mutation<Order, string>({
      query: (orderNumber) => ({ url: `${pathOf(orderNumber)}/switch-to-cod`, method: 'POST' }),
      transformResponse: unwrap<Order>,
      onQueryStarted: keepOrder,
      invalidatesTags: (_result, error) => (error ? ['Order'] : ['OrderList']),
    }),
    cancelOrder: build.mutation<Order, { orderNumber: string } & Schema<'CancelOrderDto'>>({
      query: ({ orderNumber, ...body }) => ({
        url: `${pathOf(orderNumber)}/cancel`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<Order>,
      onQueryStarted: keepOrder,
      invalidatesTags: (_result, error) => (error ? ['Order'] : ['OrderList']),
    }),
    lookUpOrder: build.mutation<Schema<'TrackingTokenDto'>, Schema<'TrackLookupDto'>>({
      query: (body) => ({ url: '/store/track/lookup', method: 'POST', body }),
      transformResponse: unwrap<Schema<'TrackingTokenDto'>>,
    }),
  }),
});

export const {
  useOrderQuery,
  useAccountOrdersQuery,
  usePayOrderMutation,
  useVerifyPaymentMutation,
  useSwitchToCodMutation,
  useCancelOrderMutation,
  useLookUpOrderMutation,
} = ordersApi;
