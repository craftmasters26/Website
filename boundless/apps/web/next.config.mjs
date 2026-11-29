import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

// Boundless is served at https://boundlessproductions.org/boundless (set NEXT_PUBLIC_BASE_PATH='' to serve at a domain root).
const rawBase = (process.env.NEXT_PUBLIC_BASE_PATH ?? '/boundless').trim().replace(/\/+$/, '');
const basePath = rawBase === '' || rawBase === '/' ? '' : rawBase.startsWith('/') ? rawBase : `/${rawBase}`;

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Every page, API route and /_next asset is served under this path. Header sources below are relative to it automatically.
  ...(basePath ? { basePath } : {}),
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  poweredByHeader: false,
  // A self-contained server for the Docker image (docker/Dockerfile, target web). The tracing root is the monorepo so @boundless/shared is included.
  output: 'standalone',
  outputFileTracingRoot: path.join(here, '../..'),
  transpilePackages: ['@boundless/shared'],
  webpack(config) {
    // The shared package is TypeScript source in this monorepo: resolve it directly, no build step needed.
    config.resolve.alias['@boundless/shared$'] = path.join(here, '../../packages/shared/src/index.ts');
    config.resolve.alias['@boundless/shared'] = path.join(here, '../../packages/shared/src');
    return config;
  },
  async headers() {
    const prod = process.env.NODE_ENV === 'production';
    // Next injects small inline scripts and styles, so script/style allow 'unsafe-inline'. Everything else is locked to this site and Discord's CDN.
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${prod ? '' : " 'unsafe-eval'"}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://cdn.discordapp.com",
      "font-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://discord.com",
      "object-src 'none'",
    ].join('; ');
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
          ...(prod ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
        ],
      },
      // No CORS headers are ever sent: the API is for this site's own pages only.
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      { source: '/:lang/dashboard/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      { source: '/:lang/staff/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }, { key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
      {
        source: '/:path*\\.(svg|png|ico|woff2)',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;
