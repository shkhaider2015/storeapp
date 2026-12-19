import { GET } from './route';

describe('GET /api/health', () => {
  it('reports the web process as up', async () => {
    const res = GET();
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ data: { status: 'ok' } });
  });
});
