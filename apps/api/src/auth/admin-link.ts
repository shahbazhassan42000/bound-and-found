import { eq } from 'drizzle-orm';
import { env } from '../config/env.js';
import { createDatabase } from '../database/client.js';
import { user } from '../database/schema.js';
import { createPasswordLink, INVITE_DAYS } from './password-links.js';

/*
 * `npm run admin:link` prints a one-time link to set the admin's password, for
 * the first sign-in or if email is not working yet. Give the site's address to
 * get a link for a site other than this computer's:
 *
 *   npm run admin:link -- https://example.vercel.app
 */
const site = new URL(process.argv[2] ?? env.appUrl).origin;
const db = createDatabase();
try {
  const [admin] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, env.ADMIN_EMAIL));
  if (!admin) {
    throw new Error('There is no admin account yet. Run "npm run db:migrate".');
  }
  const { path } = await createPasswordLink(db, admin.id);
  console.log(
    `Open this to set the password for ${env.ADMIN_EMAIL}.\nIt works once and expires in ${INVITE_DAYS} days:\n\n${site}${path}\n`,
  );
} finally {
  await db.$client.end();
}
