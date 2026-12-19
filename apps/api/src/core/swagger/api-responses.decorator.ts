import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { ErrorResponseDto } from './error-response.dto';

const DESCRIPTIONS: Record<number, string> = {
  400: 'Validation failed or bad request',
  401: 'Not authenticated',
  403: 'Not allowed',
  404: 'Not found',
  409: 'Conflict (stale version, invalid status change, duplicate)',
  422: 'Idempotency-Key reused with a different request',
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
