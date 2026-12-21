import { handleSchedule } from '@vercel/schedules';
import { createDatabase } from '../database/client.js';
import { Mailer } from '../mail/mailer.js';
import { sendReminders } from './reminders.js';

const db = createDatabase();
const mailer = new Mailer(db);

/** What Vercel runs every hour. It has no public address. See vercel.json. */
export const POST = handleSchedule(async () => {
  console.log(await sendReminders({ db, mailer }));
});
