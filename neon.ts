import { defineConfig } from '@neon/config/v1';

export default defineConfig({
  // Sign-in runs inside the API (apps/api/src/auth), not on Neon Auth.
  auth: false,
  buckets: {
    // Book covers. Private: the API serves them, and Vercel's CDN caches them.
    books: { access: 'private' },
  },
  preview: {
    // Live chats. Browsers connect to it from the site, and from nowhere else.
    realtime: {
      allowedOrigins: [
        'https://bound-and-found.vercel.app',
        'http://localhost:3000',
      ],
    },
  },
  branch: (branch) => {
    // `neon checkout <name> --create` makes a copy of the data and the covers
    // to try things on. It removes itself after a week.
    if (!branch.isDefault && !branch.exists) return { ttl: '7d' };
    return {};
  },
});
