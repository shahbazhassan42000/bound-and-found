import { env } from '../config/env.js';

/*
 * The club runs on one clock. "Due 21 January" and "remind me on Mondays" mean
 * that day where the club is, not in UTC.
 */
export const CLUB_TIMEZONE = env.CLUB_TIMEZONE;

export const DAY_MS = 24 * 60 * 60 * 1000;

/** A calendar day written YYYY-MM-DD. */
export type Day = string;

const partsFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLUB_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function clubParts(instant: Date) {
  const parts: Record<string, number> = {};
  for (const { type, value } of partsFormat.formatToParts(instant)) {
    if (type !== 'literal') parts[type] = Number(value);
  }
  return parts as Record<
    'year' | 'month' | 'day' | 'hour' | 'minute' | 'second',
    number
  >;
}

/** The club's calendar day and hour at an instant. */
export function clubClock(instant: Date): { day: Day; hour: number } {
  const { year, month, day, hour } = clubParts(instant);
  const pad = (value: number) => String(value).padStart(2, '0');
  return { day: `${year}-${pad(month)}-${pad(day)}`, hour };
}

export function addDays(day: Day, days: number): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

export function daysBetween(from: Day, to: Day): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS,
  );
}

/** Someone born on 29 February turns a year older on 1 March in other years. */
export function ageOn(birthDate: Day, today: Day): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

/** 1 is Monday, 7 is Sunday. */
export function weekdayOf(day: Day): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
}

export function daysInMonth(day: Day): number {
  const [year, month] = day.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * The last second of a club day, as an instant. A book due on the 21st is on
 * time all through the 21st.
 */
export function endOfClubDay(day: Day): Date {
  const wanted = Date.parse(`${day}T23:59:59Z`);
  // Find the offset by asking what the club's clock says at a nearby instant,
  // then settle once more in case the clocks changed in between.
  let instant = wanted;
  for (let pass = 0; pass < 2; pass++) {
    const p = clubParts(new Date(instant));
    const shown = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
    );
    instant += wanted - shown;
  }
  return new Date(instant);
}

export function isOverdue(
  dueAt: Date | null,
  status: string,
  now = new Date(),
): boolean {
  return status === 'lent' && dueAt !== null && dueAt < now;
}

/** "Thursday, 21 January 2027", for a day written YYYY-MM-DD. */
export const longDay = (day: Day): string => longDate(endOfClubDay(day));

/** "Thursday, 21 January 2027" */
export function longDate(instant: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: CLUB_TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(instant);
}
