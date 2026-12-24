import { BadRequestException } from '@nestjs/common';
import {
  addDays,
  clubClock,
  type Day,
  daysBetween,
  endOfClubDay,
} from '../common/dates.js';

export const LONGEST_LOAN_DAYS = 365;

/**
 * The end of the day a book is to be back by. More time has to be later than
 * the date it is due now.
 */
export function dueDate(day: Day, dueNow?: Date): Date {
  const today = clubClock(new Date()).day;
  if (day < today) {
    throw new BadRequestException('Choose a return date from today onwards');
  }
  if (dueNow && day <= clubClock(dueNow).day) {
    throw new BadRequestException(
      'Choose a later return date than the one it has now',
    );
  }
  if (day > addDays(today, LONGEST_LOAN_DAYS)) {
    throw new BadRequestException('Choose a return date within a year');
  }
  return endOfClubDay(day);
}

/** A day that a book went back: one that has come, since it was lent. */
export function returnDay(day: Day, lentAt: Date | null): Day {
  if (day > clubClock(new Date()).day) {
    throw new BadRequestException('Choose a day that has already come');
  }
  if (lentAt && day < clubClock(lentAt).day) {
    throw new BadRequestException('Choose a day after the book was lent');
  }
  return day;
}

/**
 * When a book came back. A librarian may only hear of it days later, and a
 * reader who was on time should not be down as late for that.
 */
export function returnTime(day: Day | undefined, lentAt: Date | null): Date {
  const now = new Date();
  if (!day || day === clubClock(now).day) return now;
  return endOfClubDay(returnDay(day, lentAt));
}

/** Days past its date that a book came back, or is by now. 0 if on time. */
export const daysLate = (dueAt: Date, returnedAt: Date | null): number =>
  Math.max(
    0,
    daysBetween(clubClock(dueAt).day, clubClock(returnedAt ?? new Date()).day),
  );
