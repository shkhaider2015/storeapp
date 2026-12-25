import { type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope } from '@/lib/api/base-api';

export type Role = Schema<'RoleDto'>;
export type PermissionInfo = Schema<'PermissionDto'>;

/** Roles and the permission catalogue (SUPER_ADMIN, `roles.manage`). */
export const rolesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    roles: build.query<Role[], void>({
      query: () => '/admin/roles',
      transformResponse: (r: Envelope<Role[]>) => r.data,
      providesTags: (result) => [
        { type: 'Role', id: 'LIST' },
        ...(result?.map((role) => ({ type: 'Role' as const, id: role.id })) ?? []),
      ],
    }),
    permissions: build.query<PermissionInfo[], void>({
      query: () => '/admin/permissions',
      transformResponse: (r: Envelope<PermissionInfo[]>) => r.data,
      providesTags: ['Permission'],
    }),
    createRole: build.mutation<Role, Schema<'CreateRoleDto'>>({
      query: (body) => ({ url: '/admin/roles', method: 'POST', body }),
      transformResponse: (r: Envelope<Role>) => r.data,
      invalidatesTags: [{ type: 'Role', id: 'LIST' }],
    }),
    updateRole: build.mutation<Role, { id: string } & Schema<'UpdateRoleDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/roles/${id}`, method: 'PATCH', body }),
      transformResponse: (r: Envelope<Role>) => r.data,
      invalidatesTags: (_r, _e, { id }) => [
        { type: 'Role', id },
        { type: 'Role', id: 'LIST' },
      ],
    }),
    deleteRole: build.mutation<void, { id: string; version: number }>({
      query: ({ id, version }) => ({
        url: `/admin/roles/${id}`,
        method: 'DELETE',
        params: { version },
      }),
      invalidatesTags: [{ type: 'Role', id: 'LIST' }],
    }),
  }),
});

export const {
  useRolesQuery,
  usePermissionsQuery,
  useCreateRoleMutation,
  useUpdateRoleMutation,
  useDeleteRoleMutation,
} = rolesApi;
