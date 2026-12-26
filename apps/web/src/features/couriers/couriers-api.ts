import { type operations, type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';

export type Courier = Schema<'CourierDto'>;
export type CoverageRow = Schema<'CoverageRowDto'>;
export type CoverageQuery = NonNullable<
  operations['AdminCouriersController_coverageOf']['parameters']['query']
>;

/** Couriers and the cities they serve (`couriers.coverage`). */
export const couriersApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    couriers: build.query<Courier[], void>({
      query: () => '/admin/couriers',
      transformResponse: unwrap<Courier[]>,
      providesTags: ['Courier'],
    }),
    coverage: build.query<
      { items: CoverageRow[]; meta: PageMeta },
      { courierId: string } & CoverageQuery
    >({
      query: ({ courierId, ...params }) => ({
        url: `/admin/couriers/${courierId}/coverage`,
        params,
      }),
      transformResponse: ({ data, meta }: Envelope<CoverageRow[], PageMeta>) => ({
        items: data,
        meta,
      }),
      providesTags: ['Coverage'],
    }),
    setCoverageOverride: build.mutation<
      CoverageRow,
      { courierId: string; cityId: string } & Schema<'SetCoverageOverrideDto'>
    >({
      query: ({ courierId, cityId, ...body }) => ({
        url: `/admin/couriers/${courierId}/coverage/${cityId}`,
        method: 'PUT',
        body,
      }),
      transformResponse: unwrap<CoverageRow>,
      invalidatesTags: (result) => (result ? ['Coverage'] : []),
    }),
    syncCoverage: build.mutation<null, string>({
      query: (courierId) => ({ url: `/admin/couriers/${courierId}/coverage/sync`, method: 'POST' }),
      transformResponse: () => null,
    }),
  }),
});

export const {
  useCouriersQuery,
  useCoverageQuery,
  useSetCoverageOverrideMutation,
  useSyncCoverageMutation,
} = couriersApi;
