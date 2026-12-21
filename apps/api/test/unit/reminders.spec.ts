import { describe, expect, it } from 'vitest';
import {
  followUpFor,
  isReminderDay,
  type ReminderPlan,
} from '../../src/reminders/when.js';

const plan = (over: Partial<ReminderPlan>): ReminderPlan => ({
  reminderFrequency: 'weekly',
  reminderWeekday: 1,
  reminderMonthday: 1,
  reminderSince: null,
  ...over,
});

describe("a librarian's own reminder", () => {
  it('after a week, counts from the day it was chosen', () => {
    const weekly = plan({ reminderSince: '2026-12-21' });
    expect(isReminderDay(weekly, '2026-12-21')).toBe(false);
    expect(isReminderDay(weekly, '2026-12-27')).toBe(false);
    expect(isReminderDay(weekly, '2026-12-28')).toBe(true);
    expect(isReminderDay(weekly, '2027-01-04')).toBe(true);
  });

  it('on weekends, comes on Saturday only', () => {
    const weekend = plan({ reminderFrequency: 'weekend' });
    expect(isReminderDay(weekend, '2026-12-26')).toBe(true);
    expect(isReminderDay(weekend, '2026-12-27')).toBe(false);
  });

  it('on a chosen weekday', () => {
    const thursdays = plan({
      reminderFrequency: 'weekday',
      reminderWeekday: 4,
    });
    expect(isReminderDay(thursdays, '2026-12-24')).toBe(true);
    expect(isReminderDay(thursdays, '2026-12-25')).toBe(false);
  });

  it('on a day of the month, using the last day in shorter months', () => {
    const the31st = plan({
      reminderFrequency: 'monthday',
      reminderMonthday: 31,
    });
    expect(isReminderDay(the31st, '2026-12-31')).toBe(true);
    expect(isReminderDay(the31st, '2027-02-28')).toBe(true);
    expect(isReminderDay(the31st, '2028-02-28')).toBe(false);
    expect(isReminderDay(the31st, '2028-02-29')).toBe(true);
  });
});

describe('following up a loan', () => {
  it('says nothing until three days before', () => {
    expect(followUpFor('2027-01-20', '2027-01-16')).toBeNull();
    expect(followUpFor('2027-01-20', '2027-01-17')).toEqual({
      kind: 'due-soon',
    });
    expect(followUpFor('2027-01-20', '2027-01-20')).toEqual({
      kind: 'due-soon',
    });
  });

  it('chases the day after, then once a week', () => {
    const notice = (today: string) => {
      const followUp = followUpFor('2027-01-20', today);
      return followUp?.kind === 'overdue' ? followUp.notice : null;
    };
    expect(followUpFor('2027-01-20', '2027-01-21')).toEqual({
      kind: 'overdue',
      daysLate: 1,
      notice: 0,
    });
    expect(notice('2027-01-27')).toBe(0);
    expect(notice('2027-01-28')).toBe(1);
    expect(notice('2027-02-04')).toBe(2);
  });
});
