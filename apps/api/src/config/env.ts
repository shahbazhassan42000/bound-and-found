import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/*
 * One .env at the repository root serves local development. On Vercel the
 * variables are already in the environment and no file exists. Values that are
 * already set always win over the file.
 */
for (const directory of [process.cwd(), resolve(process.cwd(), '../..')]) {
  const file = resolve(directory, '.env');
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}

const schema = z.object({
  PORT: z.coerce.number().int().default(4000),

  DATABASE_URL: z.string().min(1),

  BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
  APP_URL: z.url().optional(),
  ADMIN_EMAIL: z.email().transform((email) => email.toLowerCase()),
  ADMIN_NAME: z.string().default('Club admin'),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** "true" asks for a birthday, phone number and so on at every sign-in. */
  GOOGLE_ASK_FOR_DETAILS: z.stringbool().default(false),

  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().default(465),
  SMTP_SECURE: z.enum(['true', 'false']).optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().optional(),

  AWS_ENDPOINT_URL_S3: z.url(),
  AWS_REGION: z.string(),
  AWS_ACCESS_KEY_ID: z.string(),
  AWS_SECRET_ACCESS_KEY: z.string(),
  COVERS_BUCKET: z.string().default('books'),

  /** Neon Realtime. Without both, open chats ask for news every few seconds. */
  NEON_REALTIME_URL: z.url().optional(),
  NEON_REALTIME_SECRET: z.string().optional(),

  GOOGLE_BOOKS_API_KEY: z.string().optional(),
  CLUB_TIMEZONE: z.string().default('Asia/Karachi'),

  VERCEL: z.string().optional(),
  VERCEL_ENV: z.enum(['production', 'preview', 'development']).optional(),
  VERCEL_URL: z.string().optional(),
  VERCEL_BRANCH_URL: z.string().optional(),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
});

export type Env = z.infer<typeof schema> & {
  /** Public address of the site, without a trailing slash. */
  appUrl: string;
  /** Every address this deployment answers on. */
  trustedOrigins: string[];
};

function resolveAppUrl(env: z.infer<typeof schema>): string {
  if (env.VERCEL_ENV === 'preview') {
    const host = env.VERCEL_BRANCH_URL ?? env.VERCEL_URL;
    if (host) return `https://${host}`;
  }
  if (env.APP_URL) return env.APP_URL;
  if (env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  }
  return 'http://localhost:3000';
}

function load(): Env {
  // An empty value in .env ("SMTP_SECURE=") means "not set".
  const present = Object.fromEntries(
    Object.entries(process.env).filter(([, value]) => value !== ''),
  );
  const result = schema.safeParse(present);
  if (!result.success) {
    const problems = result.error.issues
      .map((issue) => `  ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(
      `The environment is missing settings the API needs:\n${problems}\nSee .env.example.`,
    );
  }

  const appUrl = resolveAppUrl(result.data).replace(/\/+$/, '');
  const hosts = [
    result.data.VERCEL_URL,
    result.data.VERCEL_BRANCH_URL,
    result.data.VERCEL_PROJECT_PRODUCTION_URL,
  ].filter((host) => host !== undefined);

  return {
    ...result.data,
    appUrl,
    trustedOrigins: [
      ...new Set([appUrl, ...hosts.map((host) => `https://${host}`)]),
    ],
  };
}

export const env = load();
