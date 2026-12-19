import type { NestExpressApplication } from '@nestjs/platform-express';
import * as Sentry from '@sentry/nestjs';
import request from 'supertest';
import { parseEnv } from '../src/core/config/env.schema';
import { initSentry } from '../src/core/sentry/init-sentry';
import { createTestApp } from './support/create-test-app';

/**
 * Phase 1 "done when": an error reaches Sentry with personal data and secrets removed.
 * A capturing transport stands in for the Sentry servers.
 */
describe('Sentry reporting (e2e)', () => {
  let app: NestExpressApplication;
  const sent: string[] = [];

  beforeAll(async () => {
    const enabled = initSentry(
      {
        ...parseEnv(),
        SENTRY_DSN: 'https://public@o0.ingest.sentry.io/0',
        APP_RELEASE: 'e2e-release',
      },
      {
        transport: () => ({
          send: async (envelope) => {
            sent.push(JSON.stringify(envelope));
            return {};
          },
          flush: async () => true,
        }),
      },
    );
    expect(enabled).toBe(true);
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
    await Sentry.close();
  });

  it('reports a 500 once, scrubbed of personal data and credentials', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/e2e/boom?token=secret-tracking-token&page=1')
      .set('Authorization', 'Bearer secret-access-token')
      .set('Cookie', 'refresh=secret-refresh-token')
      .expect(500);
    await Sentry.flush(2000);

    const events = sent.filter((e) => e.includes('"exception"'));
    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event).toContain('Payment for [email] failed, phone [phone]');
    expect(event).toContain('e2e-release');
    for (const leaked of [
      'ali@example.pk',
      '923001234567',
      'secret-access-token',
      'secret-refresh-token',
      'secret-tracking-token',
    ]) {
      expect(event).not.toContain(leaked);
    }
  });

  it('does not report expected 4xx errors', async () => {
    sent.length = 0;
    await request(app.getHttpServer()).get('/api/v1/does-not-exist').expect(404);
    await Sentry.flush(2000);
    expect(sent.filter((e) => e.includes('"exception"'))).toHaveLength(0);
  });
});
