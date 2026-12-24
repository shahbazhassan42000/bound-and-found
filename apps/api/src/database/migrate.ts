import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { env } from '../config/env.js';
import { FIRST_ANSWERS } from '../help/first-answers.js';
import { createDatabase } from './client.js';
import { faq, faqWording, user } from './schema.js';

/*
 * `npm run db:migrate` brings the database up to date and makes sure the admin
 * account exists. It also gives the help bot its first answers, if it has none.
 * Safe to run again at any time.
 *
 * Migrations hold a lock for their whole session, which Neon's pooled address
 * does not support, so this uses the direct one.
 */
const db = createDatabase(process.env.DATABASE_URL_UNPOOLED || env.DATABASE_URL);
try {
  await migrate(db, {
    migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  });
  await db
    .insert(user)
    .values({
      id: randomUUID(),
      name: env.ADMIN_NAME,
      email: env.ADMIN_EMAIL,
      role: 'admin',
    })
    .onConflictDoUpdate({ target: user.email, set: { role: 'admin' } });
  if ((await db.$count(faq)) === 0) {
    for (const { question, answer, wordings } of FIRST_ANSWERS) {
      const [row] = await db
        .insert(faq)
        .values({ question, answer })
        .returning({ id: faq.id });
      await db
        .insert(faqWording)
        .values(wordings.map((wording) => ({ faqId: row!.id, wording })));
    }
  }
  console.log(`The database is up to date. ${env.ADMIN_EMAIL} is an admin.`);
} finally {
  await db.$client.end();
}
