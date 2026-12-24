import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { clubClock } from '../common/dates.js';
import type { AlertSettings } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { type AlertSettingsRow, alertSettings } from '../database/schema.js';
import { EVERYTHING_ON } from './who-wants.js';

export const alertsForm = z.object({
  enabled: z.boolean(),
  newRequests: z.boolean(),
  dailyUnanswered: z.boolean(),
  loans: z.boolean(),
  newBooks: z.boolean().default(true),
  questions: z.boolean().default(true),
  reminderEnabled: z.boolean(),
  reminderFrequency: z.enum(['weekly', 'weekend', 'weekday', 'monthday']),
  reminderWeekday: z.number().int().min(1).max(7),
  reminderMonthday: z
    .number('Choose a day from 1 to 31')
    .int('Choose a day from 1 to 31')
    .min(1, 'Choose a day from 1 to 31')
    .max(31, 'Choose a day from 1 to 31'),
});

@Injectable()
export class AlertsService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async get(userId: string): Promise<AlertSettings> {
    const row = await this.row(userId);
    return row ? toSettings(row) : EVERYTHING_ON;
  }

  async save(userId: string, next: AlertSettings): Promise<AlertSettings> {
    const before = await this.row(userId);
    // "After a week" counts from the day it was chosen. Saving the page again
    // without changing the reminder must not push the next one back.
    const startsNow =
      next.reminderEnabled &&
      !(
        before?.reminderEnabled &&
        before.reminderFrequency === next.reminderFrequency
      );
    const values = {
      ...next,
      ...(startsNow && {
        reminderSince: clubClock(new Date()).day,
        lastReminderOn: null,
      }),
    };
    const [row] = await this.db
      .insert(alertSettings)
      .values({ userId, ...values })
      .onConflictDoUpdate({ target: alertSettings.userId, set: values })
      .returning();
    return toSettings(row!);
  }

  private async row(userId: string) {
    const [row] = await this.db
      .select()
      .from(alertSettings)
      .where(eq(alertSettings.userId, userId));
    return row;
  }
}

const toSettings = (row: AlertSettingsRow): AlertSettings => ({
  enabled: row.enabled,
  newRequests: row.newRequests,
  dailyUnanswered: row.dailyUnanswered,
  loans: row.loans,
  newBooks: row.newBooks,
  questions: row.questions,
  reminderEnabled: row.reminderEnabled,
  reminderFrequency: row.reminderFrequency,
  reminderWeekday: row.reminderWeekday,
  reminderMonthday: row.reminderMonthday,
});
