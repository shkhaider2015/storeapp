import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import path from 'node:path';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  sassOptions: {
    // Component styles `@use 'tokens'`, `@use 'clay'`, … from src/styles.
    loadPaths: [path.join(__dirname, 'src/styles')],
  },
  async headers() {
    return [
      {
        // Admin pages are per-user and must never be cached or indexed.
        source: '/:locale(en|ur)/admin/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
