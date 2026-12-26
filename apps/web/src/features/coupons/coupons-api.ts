import { type operations, type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';

export type Coupon = Schema<'CouponDto'>;
export type CouponSummary = Schema<'CouponSummaryDto'>;
export type CouponRedemption = Schema<'CouponRedemptionDto'>;
export type CouponListQuery = NonNullable<
  operations['AdminCouponsController_list']['parameters']['query']
>;

interface Page<T> {
  items: T[];
  meta: PageMeta;
}

const toPage = <T>(r: Envelope<T[], PageMeta>): Page<T> => ({ items: r.data, meta: r.meta });

/** Not after a refused change: reloading would take the form with its message away. */
const changed = (result: Coupon | undefined) => (result ? (['Coupon'] as const) : []);

/** Discount codes (`coupons.manage`). */
export const couponsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    coupons: build.query<Page<CouponSummary>, CouponListQuery>({
      query: (params) => ({ url: '/admin/coupons', params }),
      transformResponse: toPage<CouponSummary>,
      providesTags: ['Coupon'],
    }),
    coupon: build.query<Coupon, string>({
      query: (id) => `/admin/coupons/${id}`,
      transformResponse: unwrap<Coupon>,
      providesTags: ['Coupon'],
    }),
    couponRedemptions: build.query<
      Page<CouponRedemption>,
      { id: string; page: number; pageSize: number }
    >({
      query: ({ id, ...params }) => ({ url: `/admin/coupons/${id}/redemptions`, params }),
      transformResponse: toPage<CouponRedemption>,
      providesTags: ['Coupon'],
    }),
    createCoupon: build.mutation<Coupon, Schema<'CreateCouponDto'>>({
      query: (body) => ({ url: '/admin/coupons', method: 'POST', body }),
      transformResponse: unwrap<Coupon>,
      invalidatesTags: changed,
    }),
    updateCoupon: build.mutation<Coupon, { id: string } & Schema<'UpdateCouponDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/coupons/${id}`, method: 'PATCH', body }),
      transformResponse: unwrap<Coupon>,
      invalidatesTags: changed,
    }),
    deleteCoupon: build.mutation<void, { id: string; version: number }>({
      query: ({ id, version }) => ({
        url: `/admin/coupons/${id}`,
        method: 'DELETE',
        params: { version },
      }),
      invalidatesTags: ['Coupon'],
    }),
  }),
});

export const {
  useCouponsQuery,
  useCouponQuery,
  useCouponRedemptionsQuery,
  useCreateCouponMutation,
  useUpdateCouponMutation,
  useDeleteCouponMutation,
} = couponsApi;
