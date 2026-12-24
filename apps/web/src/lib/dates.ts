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

const spokenCalendarDay = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

/** Wednesday 20 January, for a day written YYYY-MM-DD. */
export const spokenDay = (day: string) =>
  spokenCalendarDay.format(new Date(`${day}T00:00:00Z`));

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

/** The later of two days written YYYY-MM-DD. */
export const laterDay = (a: string, b: string) => (a > b ? a : b);

/** What a date field allows when a book is to be kept past its date. */
export const pastDue = (dueAt: string) => ({
  min: laterDay(clubDay(1, new Date(dueAt)), clubDay()),
  max: clubDay(365),
});

const clockTime = format({ hour: 'numeric', minute: '2-digit', hour12: true });

/** 4:05 pm, by the club's clock. */
export const timeOfDay = (instant: string | Date) =>
  clockTime.format(new Date(instant));

/** The day a message was sent: "Today", "Yesterday" or Wednesday 20 January. */
export function chatDay(instant: string | Date): string {
  const day = clubDay(0, new Date(instant));
  if (day === clubDay()) return 'Today';
  if (day === clubDay(-1)) return 'Yesterday';
  return spokenDate(instant);
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** "3 hours ago", "yesterday", then a date once it is old news. */
export function ago(instant: string | Date, now = Date.now()): string {
  const minutes = Math.round((new Date(instant).getTime() - now) / 60_000);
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

const A_DAY = 86_400_000;

/** Days until a book is due, by the club's calendar. Below 0 once it is late. */
export const daysLeft = (dueAt: string) =>
  Math.round(
    (Date.parse(clubDay(0, new Date(dueAt))) - Date.parse(clubDay())) / A_DAY,
  );

/** "12 days left", "due today" or "3 days late". */
export function timeLeft(dueAt: string): string {
  const left = daysLeft(dueAt);
  if (left === 0) return 'due today';
  return left > 0 ? `${days(left)} left` : `${days(-left)} late`;
}
