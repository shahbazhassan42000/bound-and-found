import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
import { Client } from 'pg';

// The database can be a continent away. See src/database/client.ts.
setDefaultAutoSelectFamilyAttemptTimeout(3_000);

/** Runs SQL on the test branch, for what the site itself has no button for. */
export async function runSql(address: string, sql: string, values?: unknown[]) {
  const database = new Client({
    connectionString: address.replace('sslmode=require', 'sslmode=verify-full'),
  });
  await database.connect();
  try {
    await database.query(sql, values);
  } finally {
    await database.end();
  }
}
