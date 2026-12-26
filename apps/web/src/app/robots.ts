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
      disallow: ['/en/admin', '/ur/admin', '/en/account', '/ur/account', '/api/'],
    },
    sitemap: `${serverEnv().webBaseUrl}/sitemap.xml`,
  };
}
