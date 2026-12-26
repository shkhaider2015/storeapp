import { type Schema } from '@storeapp/api-client';
import { type Order, ordersApi } from '@/features/orders/orders-api';
import { baseApi, unwrap } from '@/lib/api/base-api';

export type CheckoutQuote = Schema<'CheckoutQuoteDto'>;
export type PaymentMethodOffer = Schema<'PaymentMethodOfferDto'>;
export type PlaceOrderBody = Schema<'PlaceOrderDto'>;
export type PlacedOrder = Schema<'PlacedOrderDto'>;

/** From the cart to an order (/store/checkout). The API works out every amount. */
export const checkoutApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // Only asks: POST keeps the phone number out of addresses and logs.
    checkoutQuote: build.query<CheckoutQuote, Schema<'CheckoutQuoteRequestDto'>>({
      query: (body) => ({ url: '/store/checkout/quote', method: 'POST', body }),
      transformResponse: unwrap<CheckoutQuote>,
      providesTags: ['Quote'],
      keepUnusedDataFor: 0,
    }),
    requestCheckoutCode: build.mutation<void, Schema<'CheckoutCodeRequestDto'>>({
      query: (body) => ({ url: '/store/checkout/otp', method: 'POST', body }),
    }),
    verifyCheckoutCode: build.mutation<Schema<'PhoneProofDto'>, Schema<'CheckoutCodeDto'>>({
      query: (body) => ({ url: '/store/checkout/otp/verify', method: 'POST', body }),
      transformResponse: unwrap<Schema<'PhoneProofDto'>>,
    }),
    placeOrder: build.mutation<PlacedOrder, { body: PlaceOrderBody; idempotencyKey: string }>({
      query: ({ body, idempotencyKey }) => ({
        url: '/store/checkout/orders',
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
      transformResponse: unwrap<PlacedOrder>,
      onQueryStarted: async (_arg, { dispatch, queryFulfilled }) => {
        try {
          const order: Order = (await queryFulfilled).data.order;
          dispatch(ordersApi.util.upsertQueryData('order', order.orderNumber, order));
        } catch {
          // Shown on the page.
        }
      },
      invalidatesTags: (result) => (result ? ['Cart', 'OrderList'] : []),
    }),
  }),
});

export const {
  useCheckoutQuoteQuery,
  useRequestCheckoutCodeMutation,
  useVerifyCheckoutCodeMutation,
  usePlaceOrderMutation,
} = checkoutApi;
