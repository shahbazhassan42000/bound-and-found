import {
  type Day,
  daysBetween,
  daysInMonth,
  weekdayOf,
} from '../common/dates.js';
import type { ReminderFrequency } from '../contract.js';

const SATURDAY = 6;

export interface ReminderPlan {
  reminderFrequency: ReminderFrequency;
  reminderWeekday: number;
  reminderMonthday: number;
  reminderSince: Day | null;
}

/** Whether a librarian's own reminder falls on this day. */
export function isReminderDay(plan: ReminderPlan, today: Day): boolean {
  switch (plan.reminderFrequency) {
    case 'weekly': {
      if (!plan.reminderSince) return false;
      const passed = daysBetween(plan.reminderSince, today);
      return passed > 0 && passed % 7 === 0;
    }
    case 'weekend':
      return weekdayOf(today) === SATURDAY;
    case 'weekday':
      return weekdayOf(today) === plan.reminderWeekday;
    case 'monthday':
      // The 31st means the last day in months that are shorter.
      return (
        Number(today.slice(8)) ===
        Math.min(plan.reminderMonthday, daysInMonth(today))
      );
  }
}

/** A reader is told this many days ahead that a book is due. */
const DUE_SOON_DAYS = 3;

/** Overdue emails go out the day after, then once a week. */
const OVERDUE_EVERY_DAYS = 7;

export type FollowUp =
  | { kind: 'due-soon' }
  /** `notice` counts up, so each week's email is sent once. */
  | { kind: 'overdue'; daysLate: number; notice: number };

export function followUpFor(dueDay: Day, today: Day): FollowUp | null {
  const daysLate = daysBetween(dueDay, today);
  if (daysLate > 0) {
    return {
      kind: 'overdue',
      daysLate,
      notice: Math.floor((daysLate - 1) / OVERDUE_EVERY_DAYS),
    };
  }
  return -daysLate <= DUE_SOON_DAYS ? { kind: 'due-soon' } : null;
}
