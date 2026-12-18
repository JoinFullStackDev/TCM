import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // One-off static pages live in public/lp/<slug>/index.html; serve them at /lp/<slug>.
  async rewrites() {
    return [{ source: '/lp/:slug', destination: '/lp/:slug/index.html' }];
  },
  async headers() {
    return [{ source: '/lp/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }];
  },
  turbopack: {
    root: __dirname,
  },
  experimental: {
    serverActions: {
      bodySizeLimit: '50mb',
    },
  },
};

export default nextConfig;
