import { and, eq, type SQL, sql } from 'drizzle-orm';
import { isActiveStaff } from '../common/accounts.js';
import type { AlertSettings } from '../contract.js';
import type { Database } from '../database/client.js';
import { alertSettings, user } from '../database/schema.js';

/**
 * What a librarian gets until they change it. The columns in the database start
 * out the same, for when a row is made on their behalf.
 */
export const EVERYTHING_ON: AlertSettings = {
  enabled: true,
  newRequests: true,
  dailyUnanswered: true,
  loans: true,
  newBooks: true,
  questions: true,
  reminderEnabled: true,
  reminderFrequency: 'weekday',
  reminderWeekday: 1,
  reminderMonthday: 1,
};

type Alert = 'newRequests' | 'loans' | 'newBooks' | 'questions';

/** True when the librarian in this row gets the alert, or has no settings. */
export const wants = (alert: Alert) =>
  sql<boolean>`coalesce(${alertSettings.enabled} and ${alertSettings[alert]}, true)`;

/** The addresses of librarians who get an alert. */
export async function librariansWanting(
  db: Database,
  alert: Alert,
  who?: SQL,
): Promise<string[]> {
  const rows = await db
    .select({ email: user.email })
    .from(user)
    .leftJoin(alertSettings, eq(alertSettings.userId, user.id))
    .where(and(isActiveStaff, wants(alert), who));
  return rows.map(({ email }) => email);
}
