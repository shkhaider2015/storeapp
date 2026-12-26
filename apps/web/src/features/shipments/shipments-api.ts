import { type Schema } from '@storeapp/api-client';
import { type Locale, type OrderDocument } from '@storeapp/shared';
import { baseApi, type Envelope, type PageMeta, unwrap } from '@/lib/api/base-api';

export type Shipment = Schema<'ShipmentDto'>;
export type ShipmentSummary = Schema<'ShipmentSummaryDto'>;

/** A paper to print: the courier's label, or one of ours in a language. */
export type Paper =
  { shipmentId: string } | { orderId: string; document: OrderDocument; locale: Locale };

const paperUrl = (paper: Paper): string =>
  'shipmentId' in paper
    ? `/admin/shipments/${paper.shipmentId}/label`
    : `/admin/orders/${paper.orderId}/documents/${paper.document}?lang=${paper.locale}`;

const changed = (result: unknown) =>
  result
    ? (['Shipment', 'OrderFulfillment', 'AdminOrder', 'AdminOrderList', 'TaskQueue'] as const)
    : [];

/** Courier bookings and papers: docs/05-api.md "Shipments and couriers". */
export const shipmentsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    shipments: build.query<
      { items: ShipmentSummary[]; meta: PageMeta },
      { page: number; pageSize: number; bookingFailed?: boolean }
    >({
      query: (params) => ({ url: '/admin/shipments', params }),
      transformResponse: ({ data, meta }: Envelope<ShipmentSummary[], PageMeta>) => ({
        items: data,
        meta,
      }),
      providesTags: ['Shipment'],
    }),
    retryBooking: build.mutation<Shipment, { id: string } & Schema<'RetryBookingDto'>>({
      query: ({ id, ...body }) => ({
        url: `/admin/shipments/${id}/retry-booking`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<Shipment>,
      invalidatesTags: changed,
    }),
    cancelShipment: build.mutation<Shipment, { id: string } & Schema<'CancelShipmentDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/shipments/${id}/cancel`, method: 'POST', body }),
      transformResponse: unwrap<Shipment>,
      invalidatesTags: changed,
    }),
    /** Answers with an address of the file in this browser; whoever opens it frees it. */
    paper: build.mutation<string, Paper>({
      query: (paper) => ({
        url: paperUrl(paper),
        responseHandler: async (response) =>
          response.ok ? URL.createObjectURL(await response.blob()) : response.json(),
      }),
    }),
  }),
});

export const {
  useShipmentsQuery,
  useRetryBookingMutation,
  useCancelShipmentMutation,
  usePaperMutation,
} = shipmentsApi;
