import { type Schema } from '@storeapp/api-client';
import { baseApi, unwrap } from '@/lib/api/base-api';

export type CustomerProfile = Schema<'CustomerProfileDto'>;
export type Address = Schema<'AddressDto'>;
export type City = Schema<'CityDto'>;

/** Customer sign-up, sign-in and account endpoints (/auth/customer, /account). */
export const accountApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    registerByEmail: build.mutation<void, Schema<'RegisterByEmailDto'>>({
      query: (body) => ({ url: '/auth/customer/register/email', method: 'POST', body }),
    }),
    verifyEmail: build.mutation<Schema<'VerifyEmailResultDto'>, Schema<'VerifyEmailDto'>>({
      query: (body) => ({ url: '/auth/customer/verify-email', method: 'POST', body }),
      transformResponse: unwrap<Schema<'VerifyEmailResultDto'>>,
      invalidatesTags: (result) => (result ? ['Customer'] : []),
    }),
    customerLogin: build.mutation<Schema<'CustomerLoginResultDto'>, Schema<'CustomerLoginDto'>>({
      query: (body) => ({ url: '/auth/customer/login', method: 'POST', body }),
      transformResponse: unwrap<Schema<'CustomerLoginResultDto'>>,
    }),
    requestLoginCode: build.mutation<void, Schema<'RequestCodeDto'>>({
      query: (body) => ({ url: '/auth/customer/otp/request', method: 'POST', body }),
    }),
    loginWithCode: build.mutation<Schema<'CodeLoginResultDto'>, Schema<'VerifyCodeDto'>>({
      query: (body) => ({ url: '/auth/customer/otp/verify', method: 'POST', body }),
      transformResponse: unwrap<Schema<'CodeLoginResultDto'>>,
    }),
    customerLogout: build.mutation<void, void>({
      query: () => ({ url: '/auth/customer/logout', method: 'POST' }),
    }),
    customerForgotPassword: build.mutation<void, Schema<'ForgotCustomerPasswordDto'>>({
      query: (body) => ({ url: '/auth/customer/password/forgot', method: 'POST', body }),
    }),
    resetWithLink: build.mutation<void, Schema<'ResetWithLinkDto'>>({
      query: (body) => ({ url: '/auth/customer/password/reset', method: 'POST', body }),
    }),
    resetWithCode: build.mutation<void, Schema<'ResetWithCodeDto'>>({
      query: (body) => ({ url: '/auth/customer/password/reset-with-code', method: 'POST', body }),
    }),

    customerProfile: build.query<CustomerProfile, void>({
      query: () => '/account/profile',
      transformResponse: unwrap<CustomerProfile>,
      providesTags: ['Customer'],
    }),
    updateProfile: build.mutation<CustomerProfile, Schema<'UpdateProfileDto'>>({
      query: (body) => ({ url: '/account/profile', method: 'PATCH', body }),
      transformResponse: unwrap<CustomerProfile>,
      invalidatesTags: ['Customer'],
    }),
    requestEmailChange: build.mutation<void, Schema<'ChangeEmailDto'>>({
      query: (body) => ({ url: '/account/email', method: 'POST', body }),
    }),
    requestPhoneChange: build.mutation<void, Schema<'ChangePhoneDto'>>({
      query: (body) => ({ url: '/account/phone', method: 'POST', body }),
    }),
    confirmPhoneChange: build.mutation<CustomerProfile, Schema<'ConfirmPhoneDto'>>({
      query: (body) => ({ url: '/account/phone/verify', method: 'POST', body }),
      transformResponse: unwrap<CustomerProfile>,
      invalidatesTags: (result) => (result ? ['Customer'] : []),
    }),
    setCustomerPassword: build.mutation<void, Schema<'SetCustomerPasswordDto'>>({
      query: (body) => ({ url: '/account/password', method: 'POST', body }),
      invalidatesTags: (_result, error) => (error ? [] : ['Customer']),
    }),

    addresses: build.query<Address[], void>({
      query: () => '/account/addresses',
      transformResponse: unwrap<Address[]>,
      providesTags: ['Address'],
    }),
    addAddress: build.mutation<Address, Schema<'AddressInputDto'>>({
      query: (body) => ({ url: '/account/addresses', method: 'POST', body }),
      transformResponse: unwrap<Address>,
      invalidatesTags: ['Address'],
    }),
    updateAddress: build.mutation<Address, { id: string; body: Schema<'AddressInputDto'> }>({
      query: ({ id, body }) => ({ url: `/account/addresses/${id}`, method: 'PUT', body }),
      transformResponse: unwrap<Address>,
      invalidatesTags: ['Address'],
    }),
    deleteAddress: build.mutation<void, string>({
      query: (id) => ({ url: `/account/addresses/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Address'],
    }),
    cities: build.query<City[], void>({
      query: () => '/store/cities',
      transformResponse: unwrap<City[]>,
    }),
  }),
});

export const {
  useRegisterByEmailMutation,
  useVerifyEmailMutation,
  useCustomerLoginMutation,
  useRequestLoginCodeMutation,
  useLoginWithCodeMutation,
  useCustomerLogoutMutation,
  useCustomerForgotPasswordMutation,
  useResetWithLinkMutation,
  useResetWithCodeMutation,
  useCustomerProfileQuery,
  useLazyCustomerProfileQuery,
  useUpdateProfileMutation,
  useRequestEmailChangeMutation,
  useRequestPhoneChangeMutation,
  useConfirmPhoneChangeMutation,
  useSetCustomerPasswordMutation,
  useAddressesQuery,
  useAddAddressMutation,
  useUpdateAddressMutation,
  useDeleteAddressMutation,
  useCitiesQuery,
} = accountApi;
