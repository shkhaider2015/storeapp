import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { ErrorResponseDto } from './error-response.dto';

const DESCRIPTIONS: Record<number, string> = {
  400: 'Validation failed or bad request',
  401: 'Not authenticated',
  403: 'Not allowed',
  404: 'Not found',
  409: 'Conflict (stale version, invalid status change, duplicate)',
  413: 'File too large',
  422: 'Idempotency-Key reused with a different request',
  423: 'Account locked after repeated wrong passwords',
  429: 'Rate limit exceeded',
  503: 'Service unavailable',
};

/** Documents the standard error body for the given statuses (plus 500 on every route). */
export function ApiErrorResponses(...statuses: number[]) {
  return applyDecorators(
    ApiExtraModels(ErrorResponseDto),
    ...[...statuses, 500].map((status) =>
      ApiResponse({
        status,
        description: DESCRIPTIONS[status] ?? 'Internal server error',
        schema: { $ref: getSchemaPath(ErrorResponseDto) },
      }),
    ),
  );
}

/** Documents a `{ data: <model> }` success body. */
export function ApiEnvelopeResponse(model: Type<unknown>, status = 200, description?: string) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      description,
      schema: {
        type: 'object',
        required: ['data'],
        properties: { data: { $ref: getSchemaPath(model) } },
      },
    }),
  );
}

/** Documents a `{ data: <model>[] }` success body. */
export function ApiEnvelopeArrayResponse(model: Type<unknown>, status = 200, description?: string) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status,
      description,
      schema: {
        type: 'object',
        required: ['data'],
        properties: { data: { type: 'array', items: { $ref: getSchemaPath(model) } } },
      },
    }),
  );
}

/** Documents a `{ data: <model>[], meta: { page, pageSize, total } }` list body. */
export function ApiPaginatedResponse(model: Type<unknown>) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status: 200,
      schema: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: { type: 'array', items: { $ref: getSchemaPath(model) } },
          meta: {
            type: 'object',
            required: ['page', 'pageSize', 'total'],
            properties: {
              page: { type: 'integer', example: 1 },
              pageSize: { type: 'integer', example: 20 },
              total: { type: 'integer', example: 134 },
            },
          },
        },
      },
    }),
  );
}

/** Documents a `{ data: <model>[], meta: { nextCursor } }` cursor-paginated body. */
export function ApiCursorPageResponse(model: Type<unknown>) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status: 200,
      schema: {
        type: 'object',
        required: ['data', 'meta'],
        properties: {
          data: { type: 'array', items: { $ref: getSchemaPath(model) } },
          meta: {
            type: 'object',
            required: ['nextCursor'],
            properties: {
              nextCursor: {
                type: 'string',
                nullable: true,
                description: 'Pass as `cursor` for the next page; null on the last page',
              },
            },
          },
        },
      },
    }),
  );
}
