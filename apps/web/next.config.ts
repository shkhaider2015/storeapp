import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
import path from 'node:path';
import { DEVICE_SIZES, IMAGE_SIZES } from './src/lib/image-widths';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // Uploaded images come in fixed sizes from the API (components/common/media-image.tsx).
  images: { deviceSizes: DEVICE_SIZES, imageSizes: IMAGE_SIZES },
  experimental: {
    // proxy.ts forwards uploads to the API. Next silently cuts larger bodies off, and its
    // default (10 MB) is too small for a 10 MB image plus the form around it.
    proxyClientMaxBodySize: '11mb',
  },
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
