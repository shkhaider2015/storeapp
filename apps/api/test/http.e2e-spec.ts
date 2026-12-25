import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createTestApp } from './support/create-test-app';

describe('HTTP conventions (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  it('GET /api/v1/health/live returns the envelope and a request id', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    expect(res.body).toEqual({ data: { status: 'ok' } });
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('GET /api/v1/health/ready checks the database, Redis and storage', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(res.body).toEqual({
      data: { status: 'ok', checks: { database: 'up', redis: 'up', storage: 'up' } },
    });
  });

  it('returns the standard error body for unknown routes, with the caller request id', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/does-not-exist')
      .set('X-Request-Id', 'trace-e2e-0001')
      .expect(404);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: 'trace-e2e-0001' });
    expect(res.headers['x-request-id']).toBe('trace-e2e-0001');
  });

  it('reports validation errors per field without echoing values', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/e2e/echo')
      .send({ email: 'not-an-email', quantity: 0, extra: 'x' })
      .expect(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    const fields = res.body.error.details.map((d: { field: string }) => d.field).sort();
    expect(fields).toEqual(['email', 'extra', 'quantity']);
    expect(JSON.stringify(res.body)).not.toContain('not-an-email');
  });

  it('accepts and transforms valid input', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/e2e/echo')
      .send({ email: 'a@b.co', quantity: 2 })
      .expect(200);
    expect(res.body).toEqual({ data: { email: 'a@b.co', quantity: 2 } });
  });

  it('hides internal error details behind INTERNAL_ERROR', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/e2e/boom').expect(500);
    expect(res.body.error).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
    });
    expect(JSON.stringify(res.body)).not.toMatch(/ali@example|923001234567/);
  });

  it('sets security headers and hides the framework', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('serves the OpenAPI document with the standard error schema', async () => {
    const res = await request(app.getHttpServer()).get('/api/docs-json').expect(200);
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/api/v1/health/live', '/api/v1/health/ready']),
    );
    expect(res.body.components.schemas.ErrorResponseDto).toBeDefined();
  });

  it('rate-limits per client and answers 429 RATE_LIMITED', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 3; i++) await request(server).get('/api/v1/e2e/limited').expect(200);
    const res = await request(server).get('/api/v1/e2e/limited').expect(429);
    expect(res.body.error.code).toBe('RATE_LIMITED');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
  });
});
