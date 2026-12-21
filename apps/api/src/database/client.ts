import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { attachDatabasePool } from '@vercel/functions';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { env } from '../config/env.js';
import * as schema from './schema.js';

/*
 * Node tries each of a server's addresses for 250 ms before it gives up on it.
 * A healthy connection from another continent takes longer than that.
 */
setDefaultAutoSelectFamilyAttemptTimeout(3_000);

/**
 * Neon's address says sslmode=require, which pg treats as "check the
 * certificate as well" today but plans to loosen. This asks for the check.
 */
function withCertificateCheck(connectionString: string): string {
  const url = new URL(connectionString);
  if (url.searchParams.get('sslmode') === 'require') {
    url.searchParams.set('sslmode', 'verify-full');
  }
  return url.href;
}

export function createDatabase(connectionString = env.DATABASE_URL) {
  const pool = new Pool({
    connectionString: withCertificateCheck(connectionString),
    max: 5,
    idleTimeoutMillis: 5_000,
    connectionTimeoutMillis: 15_000,
  });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (error) => {
    console.error('Idle database connection failed:', error.message);
  });
  // Lets Vercel close idle connections before it pauses the function.
  attachDatabasePool(pool);
  return drizzle(pool, { schema });
}

export type Database = ReturnType<typeof createDatabase>;
export type Transaction = Parameters<
  Parameters<Database['transaction']>[0]
>[0];
