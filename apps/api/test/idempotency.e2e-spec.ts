import type { NestExpressApplication } from '@nestjs/platform-express';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from './support/create-test-app';
import { orderCount } from './support/e2e-test.controller';

describe('Idempotency-Key (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(() => app.close());

  const post = (key?: string, body: object = { item: 'shirt' }) => {
    const req = request(app.getHttpServer()).post('/api/v1/e2e/orders').send(body);
    return key ? req.set('Idempotency-Key', key) : req;
  };

  it('requires the header', async () => {
    const res = await post().expect(400);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('rejects malformed keys', async () => {
    const res = await post('short').expect(400);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_INVALID');
  });

  it('runs the handler once and replays the first response for a retry', async () => {
    const key = randomUUID();
    const before = orderCount();
    const first = await post(key).expect(201);
    const retry = await post(key).expect(201);
    expect(retry.body).toEqual(first.body);
    expect(retry.headers['idempotent-replayed']).toBe('true');
    expect(orderCount()).toBe(before + 1);
  });

  it('rejects the same key with a different body', async () => {
    const key = randomUUID();
    await post(key, { item: 'shirt' }).expect(201);
    const res = await post(key, { item: 'perfume' }).expect(422);
    expect(res.body.error.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('releases the key when the request fails, so it can be retried', async () => {
    const key = randomUUID();
    await post(key, { item: 42 }).expect(400);
    await post(key, { item: 'shirt' }).expect(201);
  });

  it('lets only one of two concurrent requests through', async () => {
    const key = randomUUID();
    const before = orderCount();
    const results = await Promise.all([post(key), post(key)]);
    expect(orderCount()).toBe(before + 1);
    const statuses = results.map((r) => r.status).sort();
    // The loser either sees the in-progress conflict or, if the winner finished first, the replay.
    expect([
      [201, 201],
      [201, 409],
    ]).toContainEqual(statuses);
  });
});
