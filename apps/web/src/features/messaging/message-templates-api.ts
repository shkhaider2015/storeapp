import { type Schema } from '@storeapp/api-client';
import { baseApi, unwrap } from '@/lib/api/base-api';

export type MessageTemplate = Schema<'MessageTemplateDto'>;
export type MessageTemplatePreview = Schema<'MessageTemplatePreviewDto'>;

/** Texts of the messages customers get (SUPER_ADMIN, `templates.manage`). */
export const messageTemplatesApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    messageTemplates: build.query<MessageTemplate[], void>({
      query: () => '/admin/message-templates',
      transformResponse: unwrap<MessageTemplate[]>,
      providesTags: ['MessageTemplate'],
    }),
    updateMessageTemplate: build.mutation<
      MessageTemplate,
      { id: string } & Schema<'UpdateMessageTemplateDto'>
    >({
      query: ({ id, ...body }) => ({ url: `/admin/message-templates/${id}`, method: 'PUT', body }),
      transformResponse: unwrap<MessageTemplate>,
      invalidatesTags: ['MessageTemplate'],
    }),
    previewMessageTemplate: build.mutation<
      MessageTemplatePreview,
      { id: string } & Schema<'PreviewMessageTemplateDto'>
    >({
      query: ({ id, ...body }) => ({
        url: `/admin/message-templates/${id}/preview`,
        method: 'POST',
        body,
      }),
      transformResponse: unwrap<MessageTemplatePreview>,
    }),
  }),
});

export const {
  useMessageTemplatesQuery,
  useUpdateMessageTemplateMutation,
  usePreviewMessageTemplateMutation,
} = messageTemplatesApi;
