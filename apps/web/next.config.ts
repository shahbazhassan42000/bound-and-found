import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import type { NextConfig } from 'next';

/*
 * The site needs one setting from the shared .env: the clock that dates follow.
 * It takes that one and leaves the database and mail secrets to the API.
 */
function clubTimezone() {
  if (process.env.CLUB_TIMEZONE) return process.env.CLUB_TIMEZONE;
  const file = resolve(process.cwd(), '../../.env');
  const shared = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  return shared.CLUB_TIMEZONE || 'Asia/Karachi';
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
  `connect-src 'self' data:${development ? ' ws:' : ''}`,
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const config: NextConfig = {
  env: { CLUB_TIMEZONE: clubTimezone() },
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
          value: 'camera=(), microphone=(), geolocation=()',
        },
      ],
    },
  ],
};

export default config;
