import { type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope } from '@/lib/api/base-api';

export type AdminSettings = Schema<'AdminSettingsDto'>;
export type SettingsUpdateResult = Schema<'SettingsUpdateResultDto'>;

/** Store settings for staff: fields are filtered by the caller's permissions. */
export const settingsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    adminSettings: build.query<AdminSettings, void>({
      query: () => '/admin/settings',
      transformResponse: (r: Envelope<AdminSettings>) => r.data,
      providesTags: ['Settings'],
    }),
    updateOperationalSettings: build.mutation<
      SettingsUpdateResult,
      Schema<'UpdateOperationalSettingsDto'>
    >({
      query: (body) => ({ url: '/admin/settings/operational', method: 'PATCH', body }),
      transformResponse: (r: Envelope<SettingsUpdateResult>) => r.data,
      invalidatesTags: ['Settings'],
    }),
    updateStoreSettings: build.mutation<SettingsUpdateResult, Schema<'UpdateStoreSettingsDto'>>({
      query: (body) => ({ url: '/admin/settings/store', method: 'PATCH', body }),
      transformResponse: (r: Envelope<SettingsUpdateResult>) => r.data,
      invalidatesTags: ['Settings'],
    }),
  }),
});

export const {
  useAdminSettingsQuery,
  useUpdateOperationalSettingsMutation,
  useUpdateStoreSettingsMutation,
} = settingsApi;
