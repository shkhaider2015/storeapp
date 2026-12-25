import { type operations, type Schema } from '@storeapp/api-client';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';

export type InventoryItem = Schema<'InventoryItemDto'>;
export type InventoryMovement = Schema<'InventoryMovementDto'>;
export type InventoryListQuery = NonNullable<
  operations['AdminInventoryController_list']['parameters']['query']
>;

/** Stock levels, movements and adjustments (`inventory.view` / `inventory.adjust`). */
export const inventoryApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    inventory: build.query<{ items: InventoryItem[]; meta: PageMeta }, InventoryListQuery>({
      query: (params) => ({ url: '/admin/inventory', params }),
      transformResponse: (r: Envelope<InventoryItem[], PageMeta>) => ({
        items: r.data,
        meta: r.meta,
      }),
      providesTags: ['Inventory'],
    }),
    /** Newest first, in cursor pages. */
    inventoryMovements: build.infiniteQuery<
      { items: InventoryMovement[]; nextCursor: string | null },
      string,
      string
    >({
      infiniteQueryOptions: {
        // '' = the first page (no cursor).
        initialPageParam: '',
        getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      },
      query: ({ queryArg: variantId, pageParam }) => ({
        url: `/admin/inventory/${variantId}/movements`,
        params: pageParam ? { cursor: pageParam } : {},
      }),
      transformResponse: (r: Envelope<InventoryMovement[], { nextCursor: string | null }>) => ({
        items: r.data,
        nextCursor: r.meta.nextCursor,
      }),
      providesTags: ['Inventory'],
    }),
    /** `idempotencyKey` stays the same when the same change is sent again. */
    adjustStock: build.mutation<
      InventoryItem,
      Schema<'AdjustStockDto'> & { idempotencyKey: string }
    >({
      query: ({ idempotencyKey, ...body }) => ({
        url: '/admin/inventory/adjustments',
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body,
      }),
      transformResponse: (r: Envelope<InventoryItem>) => unwrap(r),
      invalidatesTags: ['Inventory', 'Product'],
    }),
  }),
});

export const { useInventoryQuery, useInventoryMovementsInfiniteQuery, useAdjustStockMutation } =
  inventoryApi;
