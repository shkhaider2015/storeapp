import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { CSRF_HEADER, CustomerCookie, StaffCookie } from '../auth/auth.constants';
import { CSRF_SCHEME, CUSTOMER_COOKIE_SCHEME, STAFF_COOKIE_SCHEME } from '../auth/auth.decorators';

export const SWAGGER_PATH = 'api/docs';

/** The OpenAPI document for the HTTP API (also written to packages/api-client by `openapi`). */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Storeapp API')
    .setDescription(
      [
        'Every response uses the envelope `{ data, meta? }` or `{ error: { code, message, details?, requestId } }`.',
        '',
        'Staff sign in with `POST /api/v1/auth/staff/login`, which sets httpOnly session cookies and a readable `sa_csrf` cookie.',
        'Customers sign in under `/api/v1/auth/customer`, which sets their own cookies and a readable `sa_customer_csrf` cookie.',
        'Mutating requests that carry session cookies must send that value in the `X-CSRF-Token` header.',
        'Admin endpoints list the permissions they need under `x-permissions`.',
      ].join('\n'),
    )
    .addCookieAuth(StaffCookie.ACCESS, { type: 'apiKey', in: 'cookie' }, STAFF_COOKIE_SCHEME)
    .addCookieAuth(CustomerCookie.ACCESS, { type: 'apiKey', in: 'cookie' }, CUSTOMER_COOKIE_SCHEME)
    .addApiKey({ type: 'apiKey', in: 'header', name: CSRF_HEADER }, CSRF_SCHEME)
    .setVersion('v1')
    .build();
  return SwaggerModule.createDocument(app, config);
}

/** Swagger UI at /api/docs, JSON at /api/docs-json. */
export function setupSwagger(app: INestApplication): void {
  const document = createOpenApiDocument(app);
  SwaggerModule.setup(SWAGGER_PATH, app, document, { jsonDocumentUrl: `${SWAGGER_PATH}-json` });
}
