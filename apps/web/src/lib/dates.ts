/** The club's own clock, set in next.config.ts. Everyone sees the same dates. */
const timeZone = process.env.CLUB_TIMEZONE;

const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-GB', { timeZone, ...options });

const stamp = format({ day: 'numeric', month: 'short', year: 'numeric' });
const full = format({ day: 'numeric', month: 'long', year: 'numeric' });
const spoken = format({ weekday: 'long', day: 'numeric', month: 'long' });
const month = format({ month: 'long', year: 'numeric' });

/** 20 Jan 2027 */
export const stampDate = (instant: string | Date) =>
  stamp.format(new Date(instant));

/** 20 January 2027 */
export const fullDate = (instant: string | Date) =>
  full.format(new Date(instant));

/** Wednesday 20 January */
export const spokenDate = (instant: string | Date) =>
  spoken.format(new Date(instant));

/** January 2027 */
export const monthDate = (instant: string | Date) =>
  month.format(new Date(instant));

/** 4 March 1991. A birthday is the same day wherever the clock is. */
export const birthday = (day: string) =>
  new Date(day).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** The club's calendar day some days from now, as a date field wants it. */
export function clubDay(daysFromNow = 0, now = new Date()): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + daysFromNow);
  return day.toISOString().slice(0, 10);
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** "3 hours ago", "yesterday", then a date once it is old news. */
export function ago(instant: string, now = Date.now()): string {
  const minutes = Math.round((Date.parse(instant) - now) / 60_000);
  if (minutes > -1) return 'just now';
  if (minutes > -60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours > -24) return relative.format(hours, 'hour');
  const days = Math.round(hours / 24);
  if (days > -30) return relative.format(days, 'day');
  return `on ${fullDate(instant)}`;
}

export const days = (count: number) =>
  count === 1 ? '1 day' : `${count} days`;
