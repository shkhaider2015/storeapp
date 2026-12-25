import { type Schema } from '@storeapp/api-client';
import { type ImagePurpose, ImageStatus } from '@storeapp/shared';
import { useState } from 'react';
import { baseApi, type Envelope, unwrap } from '@/lib/api/base-api';

export type Image = Schema<'ImageDto'>;

const POLL_MS = 2_000;

/** Uploads and their processing state. */
export const imagesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    image: build.query<Image, string>({
      query: (id) => `/admin/images/${id}`,
      transformResponse: (r: Envelope<Image>) => unwrap(r),
    }),
    uploadImage: build.mutation<Image, { file: File; purpose: ImagePurpose }>({
      query: ({ file, purpose }) => {
        const body = new FormData();
        body.append('purpose', purpose);
        body.append('file', file);
        return { url: '/admin/uploads/images', method: 'POST', body };
      },
      transformResponse: (r: Envelope<Image>) => unwrap(r),
    }),
    /** The text read out for people who cannot see the image. */
    updateImage: build.mutation<Image, { id: string } & Schema<'UpdateImageDto'>>({
      query: ({ id, ...body }) => ({ url: `/admin/images/${id}`, method: 'PATCH', body }),
      transformResponse: (r: Envelope<Image>) => unwrap(r),
      invalidatesTags: ['Product'],
    }),
  }),
});

export const { useImageQuery, useUploadImageMutation, useUpdateImageMutation } = imagesApi;

export const isProcessing = (image: Image) =>
  image.status === ImageStatus.PENDING || image.status === ImageStatus.PROCESSING;

/** Follows an image until its sizes are ready; `image` is what the page already has. */
export function useProcessedImage(image: Image | null): Image | null {
  const [settledId, setSettledId] = useState<string>();
  const { currentData } = useImageQuery(image?.id ?? '', {
    skip: !image || !isProcessing(image),
    pollingInterval: image && settledId === image.id ? 0 : POLL_MS,
  });
  const current = currentData ?? image;
  // Stops the polling; set while rendering so no extra request goes out.
  if (current && !isProcessing(current) && settledId !== current.id) setSettledId(current.id);
  return current;
}
