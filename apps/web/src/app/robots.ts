import type { MetadataRoute } from 'next';
import { connection } from 'next/server';
import { serverEnv } from '@/lib/env';

export default async function robots(): Promise<MetadataRoute.Robots> {
  // Per request: WEB_BASE_URL is known when the server runs, not when it is built.
  await connection();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        // `track/`: the lookup page may be found, the orders may not.
        ...['admin', 'account', 'cart', 'checkout', 'order', 'track/'].flatMap((path) => [
          `/en/${path}`,
          `/ur/${path}`,
        ]),
        '/api/',
      ],
    },
    sitemap: `${serverEnv().webBaseUrl}/sitemap.xml`,
  };
}
