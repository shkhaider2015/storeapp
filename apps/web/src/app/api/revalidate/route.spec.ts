import { INTERNAL_KEY_HEADER, WebCacheTag } from '@storeapp/shared';
import { revalidateTag } from 'next/cache';
import { NextRequest } from 'next/server';
import { POST } from './route';

jest.mock('next/cache', () => ({ revalidateTag: jest.fn() }));

const SECRET = 'a-test-secret-of-at-least-32-characters';
process.env.INTERNAL_API_SECRET = SECRET;

const send = (body: unknown, key?: string) =>
  POST(
    new NextRequest('http://web/api/revalidate', {
      method: 'POST',
      headers: key ? { [INTERNAL_KEY_HEADER]: key } : {},
      body: JSON.stringify(body),
    }),
  );

describe('POST /api/revalidate', () => {
  beforeEach(() => jest.clearAllMocks());

  it('expires each tag once, immediately', async () => {
    const tags = [WebCacheTag.PRODUCTS, WebCacheTag.PRODUCTS, WebCacheTag.CATEGORIES];
    expect((await send({ tags }, SECRET)).status).toBe(204);
    expect(jest.mocked(revalidateTag).mock.calls).toEqual([
      [WebCacheTag.PRODUCTS, { expire: 0 }],
      [WebCacheTag.CATEGORIES, { expire: 0 }],
    ]);
  });

  it('refuses callers without the secret', async () => {
    const body = { tags: [WebCacheTag.PRODUCTS] };
    expect((await send(body)).status).toBe(403);
    expect((await send(body, `${SECRET}x`)).status).toBe(403);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([null, {}, { tags: [] }, { tags: ['other'] }, { tags: 'products' }])(
    'refuses %j',
    async (body) => {
      expect((await send(body, SECRET)).status).toBe(400);
      expect(revalidateTag).not.toHaveBeenCalled();
    },
  );
});
