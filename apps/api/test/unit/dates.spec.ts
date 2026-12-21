import { describe, expect, it } from 'vitest';
import {
  addDays,
  ageOn,
  clubClock,
  daysBetween,
  daysInMonth,
  endOfClubDay,
  isOverdue,
  longDate,
  weekdayOf,
} from '../../src/common/dates.js';

describe('the club clock', () => {
  it('uses the club day, not the UTC day', () => {
    // 20:30 on the 20th in London is already 01:30 on the 21st in Lahore.
    expect(clubClock(new Date('2026-12-20T20:30:00Z'))).toEqual({
      day: '2026-12-21',
      hour: 1,
    });
  });

  it('calls midnight hour 0', () => {
    expect(clubClock(new Date('2026-12-20T19:00:00Z')).hour).toBe(0);
  });

  it('counts days across months, years and leap days', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-21', '2027-01-20')).toBe(30);
    expect(daysBetween('2027-01-20', '2026-12-21')).toBe(-30);
  });

  it('numbers the week from Monday', () => {
    expect(weekdayOf('2026-12-21')).toBe(1);
    expect(weekdayOf('2026-12-27')).toBe(7);
  });

  it('adds a year to an age on the birthday, and 29 February on 1 March', () => {
    expect(ageOn('1991-03-04', '2026-03-03')).toBe(34);
    expect(ageOn('1991-03-04', '2026-03-04')).toBe(35);
    expect(ageOn('2000-02-29', '2027-02-28')).toBe(26);
    expect(ageOn('2000-02-29', '2027-03-01')).toBe(27);
    expect(ageOn('2000-02-29', '2028-02-29')).toBe(28);
  });

  it('knows how long each month is', () => {
    expect(daysInMonth('2027-02-10')).toBe(28);
    expect(daysInMonth('2028-02-10')).toBe(29);
    expect(daysInMonth('2026-12-01')).toBe(31);
  });
});

describe('due dates', () => {
  const dueAt = endOfClubDay('2027-01-20');

  it('last until the end of the day in the club, five hours ahead of UTC', () => {
    expect(dueAt.toISOString()).toBe('2027-01-20T18:59:59.000Z');
    expect(longDate(dueAt)).toBe('Wednesday, 20 January 2027');
  });

  it('are on time all day and overdue the next', () => {
    expect(isOverdue(dueAt, 'lent', new Date('2027-01-20T18:59:00Z'))).toBe(
      false,
    );
    expect(isOverdue(dueAt, 'lent', new Date('2027-01-20T19:00:00Z'))).toBe(
      true,
    );
  });

  it('are never overdue once the book is back', () => {
    expect(isOverdue(dueAt, 'returned', new Date('2028-01-01'))).toBe(false);
    expect(isOverdue(null, 'pending')).toBe(false);
  });
});
