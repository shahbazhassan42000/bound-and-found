import { and, asc, eq, isNull, lt, not, or, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import {
  EVERYTHING_ON,
  librariansWanting,
  wants,
} from '../alerts/who-wants.js';
import { isActiveStaff } from '../common/accounts.js';
import { clubClock, type Day, DAY_MS } from '../common/dates.js';
import type { Database } from '../database/client.js';
import {
  alertSettings,
  book,
  bookOffer,
  borrowRequest,
  location,
  user,
} from '../database/schema.js';
import type { Mailer } from '../mail/mailer.js';
import {
  dailyUnanswered,
  dueSoonLibrarian,
  dueSoonReader,
  type Email,
  overdueLibrarian,
  overdueReader,
  scheduledReminder,
  type WaitingRequest,
} from '../mail/templates.js';
import {
  askedAt,
  isLastAsked,
  isLastSaid,
  longestWaitFirst,
  moreTime,
  needsAnswer,
  saidBack,
  saysBack,
} from '../requests/request-rows.js';
import { followUpFor, isReminderDay } from './when.js';

/** Nobody wants a reminder at midnight. */
const MORNING = 9;

/** The job runs hourly but not to the minute, so "a day" is a little less. */
const ABOUT_A_DAY_MS = DAY_MS - 30 * 60 * 1000;

interface Dependencies {
  db: Database;
  mailer: Mailer;
  now?: Date;
}

export interface ReminderSummary {
  sent: Record<string, number>;
  failed: number;
}

/**
 * Runs every hour. Safe to run twice, or late: each email is claimed in the
 * database before it is sent, and one that fails is tried again next hour.
 */
export async function sendReminders({
  db,
  mailer,
  now = new Date(),
}: Dependencies): Promise<ReminderSummary> {
  const summary: ReminderSummary = { sent: {}, failed: 0 };
  // Whatever is due waits for the first run after email is set up.
  if (!mailer.configured) {
    console.warn('No reminders were sent: SMTP is not configured.');
    return summary;
  }
  const deliver = async (to: string, email: Email, dedupeKey?: string) => {
    const outcome = await mailer.send(to, email, { dedupeKey });
    if (outcome === 'sent') {
      summary.sent[email.kind] = (summary.sent[email.kind] ?? 0) + 1;
    }
    if (outcome === 'failed') summary.failed += 1;
    return outcome === 'sent';
  };

  const clock = clubClock(now);
  if (clock.hour >= MORNING) await followUpLoans({ db, now, deliver });
  await chaseUnanswered({ db, now, deliver });
  return summary;
}

type Step = {
  db: Database;
  now: Date;
  deliver: (to: string, email: Email, dedupeKey?: string) => Promise<boolean>;
};

/* ------------------------------------------------------------------ */
/* Books due soon, and books that are late                             */
/* ------------------------------------------------------------------ */

async function followUpLoans({ db, now, deliver }: Step) {
  const today = clubClock(now).day;
  const approver = alias(user, 'approver');
  const loans = await db
    .select({
      id: borrowRequest.id,
      dueAt: borrowRequest.dueAt,
      lentAt: borrowRequest.respondedAt,
      moreTime: {
        status: moreTime.status,
        until: moreTime.until,
        answeredAt: moreTime.respondedAt,
      },
      notBackAt: saidBack.respondedAt,
      reader: { name: user.name, email: user.email },
      approver: {
        email: approver.email,
        role: approver.role,
        haltedAt: approver.haltedAt,
      },
      approverWantsLoans: wants('loans'),
      book: {
        title: book.title,
        author: book.author,
        ownerName: book.ownerName,
        ownerContact: book.ownerContact,
        cityName: location.name,
      },
    })
    .from(borrowRequest)
    .innerJoin(book, eq(book.id, borrowRequest.bookId))
    .innerJoin(location, eq(location.id, book.locationId))
    .innerJoin(user, eq(user.id, borrowRequest.readerId))
    .leftJoin(approver, eq(approver.id, borrowRequest.respondedBy))
    .leftJoin(alertSettings, eq(alertSettings.userId, approver.id))
    .leftJoin(moreTime, isLastAsked)
    .leftJoin(saidBack, isLastSaid)
    .where(
      and(
        eq(borrowRequest.status, 'lent'),
        lt(borrowRequest.dueAt, new Date(now.getTime() + 5 * DAY_MS)),
        // The reader says it is back. Wait for a librarian to check.
        not(saysBack),
      ),
    )
    .orderBy(asc(borrowRequest.dueAt));

  let admins: string[] | undefined;
  for (const loan of loans) {
    const { id, dueAt, lentAt, moreTime, notBackAt, reader, approver, book } =
      loan;
    if (!dueAt) continue;
    const dueDay = clubClock(dueAt).day;
    const followUp = followUpFor(dueDay, today);
    if (!followUp) continue;

    // A short loan starts inside the "due soon" window. The email that lent
    // the book, or answered about more time or about giving it back, already
    // gave the date, so give it a day.
    const toldAt = [lentAt, moreTime?.answeredAt, notBackAt].flatMap((at) =>
      at ? [at.getTime()] : [],
    );
    const justTold =
      toldAt.length > 0 && now.getTime() - Math.max(...toldAt) < ABOUT_A_DAY_MS;
    if (followUp.kind === 'due-soon' && justTold) continue;

    // Whoever lent the book follows it up. If they have left, the admins do.
    let librarians: string[];
    if (approver && approver.role !== 'reader' && !approver.haltedAt) {
      librarians = loan.approverWantsLoans ? [approver.email] : [];
    } else {
      admins ??= await librariansWanting(db, 'loans', eq(user.role, 'admin'));
      librarians = admins;
    }

    const key =
      followUp.kind === 'overdue'
        ? `overdue:${id}:${dueDay}:${followUp.notice}`
        : `due-soon:${id}:${dueDay}`;
    const askedUntil = moreTime?.status === 'pending' ? moreTime.until : null;
    const facts = { book, reader, dueAt, askedUntil };
    const [toReader, toLibrarian] =
      followUp.kind === 'overdue'
        ? [
            overdueReader({ ...facts, daysLate: followUp.daysLate }),
            overdueLibrarian({ ...facts, daysLate: followUp.daysLate }),
          ]
        : [dueSoonReader(facts), dueSoonLibrarian(facts)];

    await deliver(reader.email, toReader, `${key}:reader`);
    for (const email of librarians) {
      await deliver(email, toLibrarian, `${key}:${email}`);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Requests nobody has answered: for a book, for more time, or to check */
/* that a book is back                                                 */
/* ------------------------------------------------------------------ */

async function chaseUnanswered({ db, now, deliver }: Step) {
  const [unanswered, offers] = await Promise.all([
    db
      .select({
        title: book.title,
        readerName: user.name,
        status: borrowRequest.status,
        said: saidBack.status,
        askedAt,
      })
      .from(borrowRequest)
      .innerJoin(book, eq(book.id, borrowRequest.bookId))
      .innerJoin(user, eq(user.id, borrowRequest.readerId))
      .leftJoin(moreTime, isLastAsked)
      .leftJoin(saidBack, isLastSaid)
      .where(needsAnswer)
      .orderBy(...longestWaitFirst),
    // Books readers would like to lend wait for an answer too.
    db
      .select({
        title: bookOffer.title,
        readerName: user.name,
        askedAt: bookOffer.createdAt,
      })
      .from(bookOffer)
      .innerJoin(user, eq(user.id, bookOffer.readerId))
      .where(eq(bookOffer.status, 'pending'))
      .orderBy(asc(bookOffer.createdAt), asc(bookOffer.id)),
  ]);
  const waitingFor = (askedAt: Date) =>
    Math.floor((now.getTime() - askedAt.getTime()) / DAY_MS);
  const waiting = [
    ...unanswered.map(({ title, readerName, status, said, askedAt }) => ({
      askedAt,
      title,
      readerName,
      kind:
        status === 'pending'
          ? ('book' as const)
          : said === 'pending'
            ? ('given-back' as const)
            : ('more-time' as const),
    })),
    ...offers.map(({ askedAt, title, readerName }) => ({
      askedAt,
      title,
      readerName,
      kind: 'offer' as const,
    })),
  ]
    // Whoever has waited longest is at the top. The sort keeps each list's
    // own order where two were asked at the same moment.
    .sort((a, b) => a.askedAt.getTime() - b.askedAt.getTime())
    .map(({ askedAt, ...request }): WaitingRequest => ({
      ...request,
      waitingDays: waitingFor(askedAt),
    }));
  const overADay = waiting.filter(({ waitingDays }) => waitingDays >= 1);
  const { day: today, hour } = clubClock(now);

  const librarians = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      settings: alertSettings,
    })
    .from(user)
    .leftJoin(alertSettings, eq(alertSettings.userId, user.id))
    .where(isActiveStaff);

  for (const { id, name, email, settings } of librarians) {
    const plan = {
      ...EVERYTHING_ON,
      reminderSince: null,
      lastDailyAt: null,
      lastReminderOn: null,
      ...settings,
    };
    if (!plan.enabled) continue;

    const send = async (letter: Email) => {
      if (await deliver(email, letter)) return;
      // Hand the turn back, so the next run tries again.
      const { lastDailyAt, lastReminderOn } = plan;
      await db
        .update(alertSettings)
        .set({ lastDailyAt, lastReminderOn })
        .where(eq(alertSettings.userId, id));
    };

    if (plan.reminderEnabled && isReminderDay(plan, today)) {
      // Their reminder lists every request, so on its day it goes out in place
      // of the daily email. A quiet morning uses it up as well: a request that
      // comes in at noon is not what it is for.
      const isTheirs =
        hour >= MORNING && (await claimReminder(db, id, now, today));
      if (isTheirs && waiting.length > 0) {
        await send(scheduledReminder({ name }, waiting));
      }
    } else if (
      plan.dailyUnanswered &&
      overADay.length > 0 &&
      (await claimDaily(db, id, now))
    ) {
      await send(dailyUnanswered({ name }, overADay));
    }
  }
}

/** True for one run a day, even if two runs overlap. */
const claimDaily = (db: Database, userId: string, now: Date) =>
  claim(
    db,
    userId,
    { lastDailyAt: now },
    or(
      isNull(alertSettings.lastDailyAt),
      lt(alertSettings.lastDailyAt, new Date(now.getTime() - ABOUT_A_DAY_MS)),
    ),
  );

/** The same, and the next daily email then waits a day from this one. */
const claimReminder = (db: Database, userId: string, now: Date, today: Day) =>
  claim(
    db,
    userId,
    { lastDailyAt: now, lastReminderOn: today },
    sql`${alertSettings.lastReminderOn} is distinct from ${today}::date`,
  );

async function claim(
  db: Database,
  userId: string,
  stamp: { lastDailyAt: Date; lastReminderOn?: Day },
  ifStillFree: SQL | undefined,
): Promise<boolean> {
  const claimed = await db
    .insert(alertSettings)
    .values({ userId, ...stamp })
    .onConflictDoUpdate({
      target: alertSettings.userId,
      set: stamp,
      setWhere: ifStillFree,
    })
    .returning({ userId: alertSettings.userId });
  return claimed.length > 0;
}
