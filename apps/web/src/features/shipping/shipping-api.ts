import { type operations, type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';

export type ShippingZone = Schema<'ShippingZoneDto'>;
export type City = Schema<'CityDto'>;
export type AdminCity = Schema<'AdminCityDto'>;
export type CityListQuery = NonNullable<
  operations['AdminCitiesController_list']['parameters']['query']
>;

interface Versioned {
  id: string;
  version: number;
}

/** A zone lists its cities and a city names its zone, so a change to one refreshes both. */
const BOTH = ['ShippingZone', 'City'] as const;

/** Shipping zones and cities (`shipping.manage`). */
export const shippingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    shippingZones: build.query<ShippingZone[], void>({
      query: () => '/admin/shipping/zones',
      transformResponse: unwrap<ShippingZone[]>,
      providesTags: ['ShippingZone'],
    }),
    createShippingZone: build.mutation<ShippingZone, Schema<'CreateShippingZoneDto'>>({
      query: (body) => ({ url: '/admin/shipping/zones', method: 'POST', body }),
      transformResponse: unwrap<ShippingZone>,
      invalidatesTags: BOTH,
    }),
    updateShippingZone: build.mutation<
      ShippingZone,
      { id: string } & Schema<'UpdateShippingZoneDto'>
    >({
      query: ({ id, ...body }) => ({ url: `/admin/shipping/zones/${id}`, method: 'PATCH', body }),
      transformResponse: unwrap<ShippingZone>,
      invalidatesTags: BOTH,
    }),
    deleteShippingZone: build.mutation<void, Versioned>({
      query: ({ id, version }) => ({
        url: `/admin/shipping/zones/${id}`,
        method: 'DELETE',
        params: { version },
      }),
      invalidatesTags: BOTH,
    }),
    /** Every active city, for pickers. The store's own list may be some minutes old. */
    cityOptions: build.query<City[], void>({
      query: () => ({ url: '/store/cities', cache: 'no-cache' }),
      transformResponse: unwrap<City[]>,
      providesTags: ['City'],
    }),
    adminCities: build.query<{ items: AdminCity[]; meta: PageMeta }, CityListQuery>({
      query: (params) => ({ url: '/admin/cities', params }),
      transformResponse: (r: Envelope<AdminCity[], PageMeta>) => ({ items: r.data, meta: r.meta }),
      providesTags: ['City'],
    }),
    createCity: build.mutation<AdminCity, Schema<'CreateCityDto'>>({
      query: (body) => ({ url: '/admin/cities', method: 'POST', body }),
      transformResponse: unwrap<AdminCity>,
      invalidatesTags: BOTH,
    }),
    updateCity: build.mutation<AdminCity, { id: string } & Schema<'UpdateCityDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/cities/${id}`, method: 'PATCH', body }),
      transformResponse: unwrap<AdminCity>,
      invalidatesTags: BOTH,
    }),
    deleteCity: build.mutation<void, Versioned>({
      query: ({ id, version }) => ({
        url: `/admin/cities/${id}`,
        method: 'DELETE',
        params: { version },
      }),
      invalidatesTags: BOTH,
    }),
  }),
});

export const {
  useShippingZonesQuery,
  useCreateShippingZoneMutation,
  useUpdateShippingZoneMutation,
  useDeleteShippingZoneMutation,
  useCityOptionsQuery,
  useAdminCitiesQuery,
  useCreateCityMutation,
  useUpdateCityMutation,
  useDeleteCityMutation,
} = shippingApi;
