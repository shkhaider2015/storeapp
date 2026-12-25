import { type operations, type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope } from '@/lib/api/base-api';

export type StaffUser = Schema<'StaffUserDto'>;
export type StaffListQuery = NonNullable<
  operations['AdminStaffController_list']['parameters']['query']
>;
export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}
export interface StaffPage {
  items: StaffUser[];
  meta: PageMeta;
}

/** Staff administration (SUPER_ADMIN, `staff.manage`). */
export const staffApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    staffList: build.query<StaffPage, StaffListQuery>({
      query: (params) => ({ url: '/admin/staff', params }),
      transformResponse: (r: Envelope<StaffUser[], PageMeta>) => ({ items: r.data, meta: r.meta }),
      providesTags: (result) => [
        { type: 'Staff', id: 'LIST' },
        ...(result?.items.map((u) => ({ type: 'Staff' as const, id: u.id })) ?? []),
      ],
    }),
    inviteStaff: build.mutation<StaffUser, Schema<'InviteStaffDto'>>({
      query: (body) => ({ url: '/admin/staff', method: 'POST', body }),
      transformResponse: (r: Envelope<StaffUser>) => r.data,
      invalidatesTags: [{ type: 'Staff', id: 'LIST' }, 'Role'],
    }),
    updateStaff: build.mutation<StaffUser, { id: string } & Schema<'UpdateStaffDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/staff/${id}`, method: 'PATCH', body }),
      transformResponse: (r: Envelope<StaffUser>) => r.data,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Staff', id },
        { type: 'Staff', id: 'LIST' },
        'Role',
      ],
    }),
    deactivateStaff: build.mutation<StaffUser, string>({
      query: (id) => ({ url: `/admin/staff/${id}/deactivate`, method: 'POST' }),
      transformResponse: (r: Envelope<StaffUser>) => r.data,
      invalidatesTags: (_r, _e, id) => [
        { type: 'Staff', id },
        { type: 'Staff', id: 'LIST' },
      ],
    }),
    reactivateStaff: build.mutation<StaffUser, string>({
      query: (id) => ({ url: `/admin/staff/${id}/reactivate`, method: 'POST' }),
      transformResponse: (r: Envelope<StaffUser>) => r.data,
      invalidatesTags: (_r, _e, id) => [
        { type: 'Staff', id },
        { type: 'Staff', id: 'LIST' },
      ],
    }),
    sendAccessLink: build.mutation<void, string>({
      query: (id) => ({ url: `/admin/staff/${id}/reset-password`, method: 'POST' }),
    }),
  }),
});

export const {
  useStaffListQuery,
  useInviteStaffMutation,
  useUpdateStaffMutation,
  useDeactivateStaffMutation,
  useReactivateStaffMutation,
  useSendAccessLinkMutation,
} = staffApi;
