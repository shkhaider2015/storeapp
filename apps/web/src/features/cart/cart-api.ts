import { type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, unwrap } from '@/lib/api/base-api';
import { type AppDispatch } from '@/store/make-store';

export type Cart = Schema<'CartDto'>;
export type CartLine = Schema<'CartLineDto'>;
export type CartCoupon = Schema<'CartCouponDto'>;
export type CartMergeNoticeItem = Schema<'CartMergeNoticeDto'>;

interface Lifecycle {
  dispatch: AppDispatch;
  queryFulfilled: Promise<{ data: Cart }>;
}

/** Every change answers with the whole cart: it replaces the one on the page. */
async function keepCart(_arg: unknown, { dispatch, queryFulfilled }: Lifecycle): Promise<void> {
  try {
    const { data } = await queryFulfilled;
    dispatch(cartApi.util.upsertQueryData('cart', undefined, data));
  } catch {
    // Shown where the change was asked for.
  }
}

/** The cart of this browser or customer (/store/cart). All amounts come from the API. */
export const cartApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    cart: build.query<Cart, void>({
      query: () => '/store/cart',
      transformResponse: (r: Envelope<Cart>) => unwrap(r),
      providesTags: ['Cart'],
      // The API tells only once what did not fit when signing in: keep it until it is read.
      merge: (current, next) => ({
        ...next,
        mergeNotices: next.mergeNotices.length ? next.mergeNotices : current.mergeNotices,
      }),
    }),
    addToCart: build.mutation<Cart, Schema<'AddCartItemDto'>>({
      query: (body) => ({ url: '/store/cart/items', method: 'POST', body }),
      transformResponse: unwrap<Cart>,
      onQueryStarted: keepCart,
      invalidatesTags: (_result, error) => (error ? [] : ['Quote']),
    }),
    changeQuantity: build.mutation<Cart, { variantId: string; quantity: number }>({
      query: ({ variantId, quantity }) => ({
        url: `/store/cart/items/${variantId}`,
        method: 'PATCH',
        body: { quantity },
      }),
      transformResponse: unwrap<Cart>,
      onQueryStarted: keepCart,
      // Stock or price changed since: show the cart as it is now.
      invalidatesTags: (_result, error) => (error ? ['Cart', 'Quote'] : ['Quote']),
    }),
    removeFromCart: build.mutation<Cart, string>({
      query: (variantId) => ({ url: `/store/cart/items/${variantId}`, method: 'DELETE' }),
      transformResponse: unwrap<Cart>,
      onQueryStarted: keepCart,
      invalidatesTags: (_result, error) => (error ? [] : ['Quote']),
    }),
    applyCoupon: build.mutation<Cart, string>({
      query: (code) => ({ url: '/store/cart/coupon', method: 'PUT', body: { code } }),
      transformResponse: unwrap<Cart>,
      onQueryStarted: keepCart,
      invalidatesTags: (_result, error) => (error ? [] : ['Quote']),
    }),
    removeCoupon: build.mutation<Cart, void>({
      query: () => ({ url: '/store/cart/coupon', method: 'DELETE' }),
      transformResponse: unwrap<Cart>,
      onQueryStarted: keepCart,
      invalidatesTags: (_result, error) => (error ? [] : ['Quote']),
    }),
  }),
});

export const {
  useCartQuery,
  useAddToCartMutation,
  useChangeQuantityMutation,
  useRemoveFromCartMutation,
  useApplyCouponMutation,
  useRemoveCouponMutation,
} = cartApi;
