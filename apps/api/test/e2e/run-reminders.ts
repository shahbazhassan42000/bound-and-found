import { createDatabase } from '../../src/database/client.js';
import { Mailer } from '../../src/mail/mailer.js';
import { sendReminders } from '../../src/reminders/reminders.js';

/** Runs the hourly job as if it were other times, one after another. */
const db = createDatabase();
const mailer = new Mailer(db);
for (const time of process.argv.slice(2)) {
  await sendReminders({ db, mailer, now: new Date(time) });
}
await db.$client.end();
