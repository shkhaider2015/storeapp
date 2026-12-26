import { type operations, type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';

export type PhoneRiskProfile = Schema<'PhoneRiskProfileDto'>;
export type PhoneRiskListQuery = NonNullable<
  operations['AdminPhoneRiskController_list']['parameters']['query']
>;

/** Phone numbers and cash on delivery (`risk.manage`). */
export const phoneRiskApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    phoneRisks: build.query<{ items: PhoneRiskProfile[]; meta: PageMeta }, PhoneRiskListQuery>({
      query: (params) => ({ url: '/admin/risk/phones', params }),
      transformResponse: ({ data, meta }: Envelope<PhoneRiskProfile[], PageMeta>) => ({
        items: data,
        meta,
      }),
      providesTags: ['PhoneRisk'],
    }),
    // Only asks: POST keeps the phone number out of addresses and logs.
    findPhoneRisk: build.query<PhoneRiskProfile[], string>({
      query: (phone) => ({ url: '/admin/risk/phones/search', method: 'POST', body: { phone } }),
      transformResponse: unwrap<PhoneRiskProfile[]>,
      providesTags: ['PhoneRisk'],
    }),
    setPhoneRisk: build.mutation<PhoneRiskProfile, Schema<'SetPhoneRiskDto'>>({
      query: (body) => ({ url: '/admin/risk/phones', method: 'PUT', body }),
      transformResponse: unwrap<PhoneRiskProfile>,
      invalidatesTags: (result) => (result ? ['PhoneRisk'] : []),
    }),
  }),
});

export const { usePhoneRisksQuery, useFindPhoneRiskQuery, useSetPhoneRiskMutation } = phoneRiskApi;
