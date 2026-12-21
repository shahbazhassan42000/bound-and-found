import { createDatabase } from '../database/client.js';
import { Mailer } from '../mail/mailer.js';
import { sendReminders } from './reminders.js';

/** `npm run reminders` does by hand what the hourly schedule does on Vercel. */
const db = createDatabase();
try {
  console.log(await sendReminders({ db, mailer: new Mailer(db) }));
} finally {
  await db.$client.end();
}
