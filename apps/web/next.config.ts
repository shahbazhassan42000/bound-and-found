import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import type { NextConfig } from 'next';

/*
 * The site needs two settings from the shared .env: the clock that dates follow,
 * and where live chats come from. It takes those and leaves the database and mail
 * secrets to the API.
 */
function setting(name: 'CLUB_TIMEZONE' | 'NEON_REALTIME_URL') {
  if (process.env[name]) return process.env[name];
  const file = resolve(process.cwd(), '../../.env');
  const shared = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  return shared[name];
}

/** Browsers may connect to it, and to nowhere else but this site. */
function liveSource() {
  const url = URL.parse(setting('NEON_REALTIME_URL') ?? '');
  return url ? ` wss://${url.host}` : '';
}

const development = process.env.NODE_ENV === 'development';

/** Suggested covers are shown from where they were found until one is saved. */
const COVER_SOURCES = [
  'https://covers.openlibrary.org',
  'https://*.archive.org',
  'https://*.mzstatic.com',
  'https://books.google.com',
].join(' ');

const contentSecurityPolicy = [
  "default-src 'self'",
  `img-src 'self' data: blob: ${COVER_SOURCES}`,
  "style-src 'self' 'unsafe-inline'",
  `script-src 'self' 'unsafe-inline'${development ? " 'unsafe-eval'" : ''}`,
  // A small picture is sometimes copied as "data:" text, which we then read.
  `connect-src 'self' data:${liveSource()}${development ? ' ws:' : ''}`,
  // Voice notes come from this site.
  "media-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  env: { CLUB_TIMEZONE: setting('CLUB_TIMEZONE') || 'Asia/Karachi' },
  poweredByHeader: false,
  turbopack: {
    root: resolve(process.cwd(), '../..'),
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: contentSecurityPolicy },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        {
          key: 'Permissions-Policy',
          // The microphone is for voice notes. The browser still asks first.
          value: 'camera=(), microphone=(self), geolocation=()',
        },
      ],
    },
  ],
};

export default config;
