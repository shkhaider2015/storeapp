import { type operations, type Schema } from '@storeapp/api-client';
import { type AxisSelection } from '@storeapp/shared';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';

export type Product = Schema<'ProductDto'>;
export type ProductSummary = Schema<'ProductSummaryDto'>;
export type ProductVariant = Schema<'ProductVariantDto'>;
export type ProductIssue = Schema<'ProductIssueDto'>;
export type VariantValue = Schema<'VariantValueDto'>;
export type CombinationPreview = Schema<'CombinationPreviewDto'>;
export type NewVariant = Schema<'NewVariantDto'>;
export type ProductListQuery = NonNullable<
  operations['AdminProductsController_list']['parameters']['query']
>;
export interface ProductPage {
  items: ProductSummary[];
  meta: PageMeta;
}

/** The status changes of `productMachine`, as the API names them. */
export type ProductAction = 'publish' | 'unpublish' | 'archive' | 'restore';

interface Versioned {
  id: string;
  version: number;
}

const LIST = { type: 'Product', id: 'LIST' } as const;

/** Products and their variants (`catalog.view` / `catalog.manage`). */
export const productsApi = baseApi.injectEndpoints({
  endpoints: (build) => {
    /** A change answers with the whole product, which replaces the one on the page. */
    const change = <Arg extends { id: string }>(
      request: (arg: Arg) => { url: string; method: string; body?: object },
    ) =>
      build.mutation<Product, Arg>({
        query: (arg) => {
          const { url, ...rest } = request(arg);
          return { url: `/admin/products/${arg.id}${url}`, ...rest };
        },
        transformResponse: (r: Envelope<Product>) => unwrap(r),
        invalidatesTags: (product) => (product ? [LIST, 'Inventory'] : []),
        onQueryStarted: async ({ id }, { dispatch, queryFulfilled }) => {
          try {
            const { data } = await queryFulfilled;
            await dispatch(productsApi.util.upsertQueryData('product', id, data));
          } catch {
            // The component shows the error.
          }
        },
      });

    return {
      products: build.query<ProductPage, ProductListQuery>({
        query: (params) => ({ url: '/admin/products', params }),
        transformResponse: (r: Envelope<ProductSummary[], PageMeta>) => ({
          items: r.data,
          meta: r.meta,
        }),
        providesTags: [LIST],
      }),
      product: build.query<Product, string>({
        query: (id) => `/admin/products/${id}`,
        transformResponse: (r: Envelope<Product>) => unwrap(r),
        providesTags: (_r, _e, id) => [{ type: 'Product', id }],
      }),
      createProduct: build.mutation<Product, Schema<'CreateProductDto'>>({
        query: (body) => ({ url: '/admin/products', method: 'POST', body }),
        transformResponse: (r: Envelope<Product>) => unwrap(r),
        invalidatesTags: [LIST],
      }),
      deleteProduct: build.mutation<void, Versioned>({
        query: ({ id, version }) => ({
          url: `/admin/products/${id}`,
          method: 'DELETE',
          params: { version },
        }),
        invalidatesTags: [LIST, 'Inventory'],
      }),

      updateProduct: change<{ id: string } & Schema<'UpdateProductDto'>>(({ id: _, ...body }) => ({
        url: '',
        method: 'PATCH',
        body,
      })),
      changeProductStatus: change<Versioned & { action: ProductAction }>(({ action, version }) => ({
        url: `/${action}`,
        method: 'POST',
        body: { version },
      })),
      replaceSpecifications: change<{ id: string } & Schema<'ReplaceSpecificationsDto'>>(
        ({ id: _, ...body }) => ({ url: '/specifications', method: 'PUT', body }),
      ),
      replaceAxes: change<{ id: string } & Schema<'ReplaceAxesDto'>>(({ id: _, ...body }) => ({
        url: '/axes',
        method: 'PUT',
        body,
      })),
      replaceProductImages: change<{ id: string } & Schema<'ReplaceProductImagesDto'>>(
        ({ id: _, ...body }) => ({ url: '/images', method: 'PUT', body }),
      ),

      /** A query although it is a POST: it saves nothing. */
      previewVariants: build.query<
        CombinationPreview[],
        { id: string; selections: AxisSelection[] }
      >({
        query: ({ id, selections }) => ({
          url: `/admin/products/${id}/variants/preview`,
          method: 'POST',
          body: { selections },
        }),
        transformResponse: (r: Envelope<CombinationPreview[]>) => unwrap(r),
        // The suggested SKUs are only free for the moment.
        keepUnusedDataFor: 0,
      }),
      generateVariants: change<{ id: string; combinations: NewVariant[] }>(({ combinations }) => ({
        url: '/variants/generate',
        method: 'POST',
        body: { combinations },
      })),
      updateVariants: change<{ id: string } & Schema<'BulkUpdateVariantsDto'>>(
        ({ id: _, ...body }) => ({ url: '/variants/bulk', method: 'POST', body }),
      ),
      updateVariant: change<{ id: string; variantId: string } & Schema<'UpdateVariantDto'>>(
        ({ id: _, variantId, ...body }) => ({
          url: `/variants/${variantId}`,
          method: 'PATCH',
          body,
        }),
      ),
      replaceVariantImages: change<
        { id: string; variantId: string } & Schema<'ReplaceVariantImagesDto'>
      >(({ id: _, variantId, ...body }) => ({
        url: `/variants/${variantId}/images`,
        method: 'PUT',
        body,
      })),
      deleteVariant: change<Versioned & { variantId: string }>(({ variantId, version }) => ({
        url: `/variants/${variantId}?version=${version}`,
        method: 'DELETE',
      })),
    };
  },
});

export const {
  useProductsQuery,
  useProductQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
  useDeleteProductMutation,
  useChangeProductStatusMutation,
  useReplaceSpecificationsMutation,
  useReplaceAxesMutation,
  useReplaceProductImagesMutation,
  usePreviewVariantsQuery,
  useGenerateVariantsMutation,
  useUpdateVariantsMutation,
  useUpdateVariantMutation,
  useReplaceVariantImagesMutation,
  useDeleteVariantMutation,
} = productsApi;
