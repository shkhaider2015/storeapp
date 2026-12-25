import { type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, unwrap } from '@/lib/api/base-api';

export type StaffProfile = Schema<'StaffProfileDto'>;

/** Staff sign-in, session and password endpoints (/auth/staff). */
export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    me: build.query<StaffProfile, void>({
      query: () => '/auth/staff/me',
      transformResponse: unwrap<StaffProfile>,
      providesTags: ['Me'],
    }),
    login: build.mutation<Schema<'StaffLoginResultDto'>, Schema<'StaffLoginDto'>>({
      query: (body) => ({ url: '/auth/staff/login', method: 'POST', body }),
      transformResponse: unwrap<Schema<'StaffLoginResultDto'>>,
    }),
    logout: build.mutation<void, void>({
      query: () => ({ url: '/auth/staff/logout', method: 'POST' }),
    }),
    changePassword: build.mutation<Schema<'StaffSessionDto'>, Schema<'ChangePasswordDto'>>({
      query: (body) => ({ url: '/auth/staff/password/change', method: 'POST', body }),
      transformResponse: (r: Envelope<Schema<'StaffSessionDto'>>) => r.data,
      invalidatesTags: ['Me'],
    }),
    forgotPassword: build.mutation<void, Schema<'ForgotPasswordDto'>>({
      query: (body) => ({ url: '/auth/staff/password/forgot', method: 'POST', body }),
    }),
    resetPassword: build.mutation<void, Schema<'SetPasswordWithLinkDto'>>({
      query: (body) => ({ url: '/auth/staff/password/reset', method: 'POST', body }),
    }),
    acceptInvite: build.mutation<void, Schema<'SetPasswordWithLinkDto'>>({
      query: (body) => ({ url: '/auth/staff/accept-invite', method: 'POST', body }),
    }),
  }),
});

export const {
  useMeQuery,
  useLazyMeQuery,
  useLoginMutation,
  useLogoutMutation,
  useChangePasswordMutation,
  useForgotPasswordMutation,
  useResetPasswordMutation,
  useAcceptInviteMutation,
} = authApi;
