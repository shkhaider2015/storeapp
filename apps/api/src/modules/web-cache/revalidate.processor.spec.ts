import type { Job } from 'bullmq';
import { type AppConfig } from '../../core/config/app-config.service';
import { RevalidateProcessor } from './revalidate.processor';
import { type RevalidateJobData } from './web-cache.service';

const SECRET = 's'.repeat(32);
const job = {
  data: { tags: ['products'] },
  attemptsMade: 0,
  opts: { attempts: 3 },
} as unknown as Job<RevalidateJobData>;

function processor(secret: string | undefined, urls = ['http://web-1', 'http://web-2']) {
  const values: Record<string, unknown> = {
    INTERNAL_API_SECRET: secret,
    WEB_REVALIDATE_URLS: urls,
  };
  return new RevalidateProcessor({ get: (key: string) => values[key] } as unknown as AppConfig);
}

describe('RevalidateProcessor', () => {
  const fetchMock = jest.fn<Promise<Response>, [URL, RequestInit]>();
  const realFetch = global.fetch;
  beforeEach(() => {
    fetchMock.mockReset().mockImplementation(() => Promise.resolve(new Response(null)));
    global.fetch = fetchMock as unknown as typeof fetch;
  });
  afterAll(() => {
    global.fetch = realFetch;
  });

  it('calls every web instance with the secret', async () => {
    expect(await processor(SECRET).process(job)).toEqual({ skipped: false });
    expect(fetchMock.mock.calls.map(([url]) => url.href)).toEqual([
      'http://web-1/api/revalidate',
      'http://web-2/api/revalidate',
    ]);
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init).toMatchObject({ method: 'POST', headers: { 'x-internal-key': SECRET } });
    expect(JSON.parse(init.body as string)).toEqual({ tags: ['products'] });
  });

  it('fails, to be retried, when one instance refuses, and still calls the others', async () => {
    fetchMock.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 503 })));
    await expect(processor(SECRET).process(job)).rejects.toThrow('http://web-1 answered 503');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does nothing without a secret', async () => {
    expect(await processor(undefined).process(job)).toEqual({ skipped: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
