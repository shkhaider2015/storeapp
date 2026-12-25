import { type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, unwrap } from '@/lib/api/base-api';

export type Category = Schema<'CategoryDto'>;
export type CategoryAttributes = Schema<'CategoryAttributesDto'>;
export type CategoryAttribute = Schema<'CategoryAttributeDto'>;
export type AssignedAttribute = Schema<'AssignedAttributeDto'>;
export type Attribute = Schema<'AttributeDto'>;
export type AttributeValue = Schema<'AttributeValueDto'>;

interface Versioned {
  id: string;
  version: number;
}

/** Categories, attributes and their values (`catalog.view` / `catalog.manage`). */
export const catalogApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** The whole tree as a flat list, each parent right before its children. */
    categories: build.query<Category[], void>({
      query: () => '/admin/categories',
      transformResponse: (r: Envelope<Category[]>) => unwrap(r),
      providesTags: ['Category'],
    }),
    createCategory: build.mutation<Category, Schema<'CreateCategoryDto'>>({
      query: (body) => ({ url: '/admin/categories', method: 'POST', body }),
      transformResponse: (r: Envelope<Category>) => unwrap(r),
      invalidatesTags: ['Category'],
    }),
    updateCategory: build.mutation<Category, { id: string } & Schema<'UpdateCategoryDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/categories/${id}`, method: 'PATCH', body }),
      transformResponse: (r: Envelope<Category>) => unwrap(r),
      invalidatesTags: ['Category', 'CategoryAttributes', 'Product'],
    }),
    moveCategory: build.mutation<Category, { id: string } & Schema<'MoveCategoryDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/categories/${id}/move`, method: 'PATCH', body }),
      transformResponse: (r: Envelope<Category>) => unwrap(r),
      invalidatesTags: ['Category', 'CategoryAttributes', 'Product'],
    }),
    reorderCategories: build.mutation<Category[], Schema<'ReorderCategoriesDto'>>({
      query: (body) => ({ url: '/admin/categories/reorder', method: 'PATCH', body }),
      transformResponse: (r: Envelope<Category[]>) => unwrap(r),
      invalidatesTags: ['Category', 'CategoryAttributes'],
    }),
    setCategoryPublished: build.mutation<Category, Versioned & { published: boolean }>({
      query: ({ id, version, published }) => ({
        url: `/admin/categories/${id}/${published ? 'publish' : 'unpublish'}`,
        method: 'POST',
        body: { version },
      }),
      transformResponse: (r: Envelope<Category>) => unwrap(r),
      invalidatesTags: ['Category', 'CategoryAttributes'],
    }),
    deleteCategory: build.mutation<void, Versioned>({
      query: ({ id, version }) => ({
        url: `/admin/categories/${id}`,
        method: 'DELETE',
        params: { version },
      }),
      invalidatesTags: ['Category', 'Attribute'],
    }),
    categoryAttributes: build.query<CategoryAttributes, string>({
      query: (id) => `/admin/categories/${id}/attributes`,
      transformResponse: (r: Envelope<CategoryAttributes>) => unwrap(r),
      providesTags: ['CategoryAttributes'],
    }),
    replaceCategoryAttributes: build.mutation<
      CategoryAttributes,
      { id: string } & Schema<'ReplaceCategoryAttributesDto'>
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/categories/${id}/attributes`,
        method: 'PUT',
        body,
      }),
      transformResponse: (r: Envelope<CategoryAttributes>) => unwrap(r),
      invalidatesTags: ['Category', 'CategoryAttributes', 'Attribute', 'Product'],
    }),

    attributes: build.query<Attribute[], void>({
      query: () => '/admin/attributes',
      transformResponse: (r: Envelope<Attribute[]>) => unwrap(r),
      providesTags: ['Attribute'],
    }),
    createAttribute: build.mutation<Attribute, Schema<'CreateAttributeDto'>>({
      query: (body) => ({ url: '/admin/attributes', method: 'POST', body }),
      transformResponse: (r: Envelope<Attribute>) => unwrap(r),
      invalidatesTags: ['Attribute'],
    }),
    updateAttribute: build.mutation<Attribute, { id: string } & Schema<'UpdateAttributeDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/attributes/${id}`, method: 'PATCH', body }),
      transformResponse: (r: Envelope<Attribute>) => unwrap(r),
      invalidatesTags: ['Attribute', 'CategoryAttributes', 'Product'],
    }),
    deleteAttribute: build.mutation<void, Versioned>({
      query: ({ id, version }) => ({
        url: `/admin/attributes/${id}`,
        method: 'DELETE',
        params: { version },
      }),
      invalidatesTags: ['Attribute'],
    }),

    attributeValues: build.query<AttributeValue[], string>({
      query: (attributeId) => `/admin/attributes/${attributeId}/values`,
      transformResponse: (r: Envelope<AttributeValue[]>) => unwrap(r),
      providesTags: ['AttributeValue'],
    }),
    createAttributeValue: build.mutation<
      AttributeValue,
      { attributeId: string } & Schema<'CreateAttributeValueDto'>
    >({
      query: ({ attributeId, ...body }) => ({
        url: `/admin/attributes/${attributeId}/values`,
        method: 'POST',
        body,
      }),
      transformResponse: (r: Envelope<AttributeValue>) => unwrap(r),
      invalidatesTags: ['AttributeValue', 'Attribute'],
    }),
    updateAttributeValue: build.mutation<
      AttributeValue,
      { attributeId: string; id: string } & Schema<'UpdateAttributeValueDto'>
    >({
      query: ({ attributeId, id, ...body }) => ({
        url: `/admin/attributes/${attributeId}/values/${id}`,
        method: 'PATCH',
        body,
      }),
      transformResponse: (r: Envelope<AttributeValue>) => unwrap(r),
      invalidatesTags: ['AttributeValue', 'Product'],
    }),
    reorderAttributeValues: build.mutation<
      AttributeValue[],
      { attributeId: string; ids: string[] }
    >({
      query: ({ attributeId, ids }) => ({
        url: `/admin/attributes/${attributeId}/values/reorder`,
        method: 'PATCH',
        body: { ids },
      }),
      transformResponse: (r: Envelope<AttributeValue[]>) => unwrap(r),
      invalidatesTags: ['AttributeValue'],
    }),
    deleteAttributeValue: build.mutation<void, { attributeId: string } & Versioned>({
      query: ({ attributeId, id, version }) => ({
        url: `/admin/attributes/${attributeId}/values/${id}`,
        method: 'DELETE',
        params: { version },
      }),
      invalidatesTags: ['AttributeValue', 'Attribute'],
    }),
  }),
});

export const {
  useCategoriesQuery,
  useCreateCategoryMutation,
  useUpdateCategoryMutation,
  useMoveCategoryMutation,
  useReorderCategoriesMutation,
  useSetCategoryPublishedMutation,
  useDeleteCategoryMutation,
  useCategoryAttributesQuery,
  useReplaceCategoryAttributesMutation,
  useAttributesQuery,
  useCreateAttributeMutation,
  useUpdateAttributeMutation,
  useDeleteAttributeMutation,
  useAttributeValuesQuery,
  useCreateAttributeValueMutation,
  useUpdateAttributeValueMutation,
  useReorderAttributeValuesMutation,
  useDeleteAttributeValueMutation,
} = catalogApi;
