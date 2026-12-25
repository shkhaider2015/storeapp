import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { EnvelopeInterceptor } from './envelope.interceptor';
import { CursorPage, Paginated } from './paginated';

const http = { getType: () => 'http' } as unknown as ExecutionContext;
const handler = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe('EnvelopeInterceptor', () => {
  const interceptor = new EnvelopeInterceptor();

  it('wraps a value in { data }', async () => {
    await expect(lastValueFrom(interceptor.intercept(http, handler({ a: 1 })))).resolves.toEqual({
      data: { a: 1 },
    });
  });

  it('uses null for empty results', async () => {
    await expect(lastValueFrom(interceptor.intercept(http, handler(undefined)))).resolves.toEqual({
      data: null,
    });
  });

  it('returns { data, meta } for paginated lists', async () => {
    const page = new Paginated([1, 2], { page: 1, pageSize: 2, total: 5 });
    await expect(lastValueFrom(interceptor.intercept(http, handler(page)))).resolves.toEqual({
      data: [1, 2],
      meta: { page: 1, pageSize: 2, total: 5 },
    });
  });

  it('returns { data, meta: { nextCursor } } for cursor pages', async () => {
    const page = new CursorPage(['a'], 'next-1');
    await expect(lastValueFrom(interceptor.intercept(http, handler(page)))).resolves.toEqual({
      data: ['a'],
      meta: { nextCursor: 'next-1' },
    });
  });
});
