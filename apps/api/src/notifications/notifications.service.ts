import { Injectable } from '@nestjs/common';
import { and, eq, gt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { SessionUser } from '../common/access.js';
import type { NotificationFeed } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { bookOffer, borrowRequest, user } from '../database/schema.js';
import {
  isWaitingOffer,
  oldestFirst,
  selectManagedOffers,
  selectOffers,
  toManagedOffer,
  toOffer,
} from '../offers/offer-rows.js';
import {
  isLastAsked,
  isLastSaid,
  longestWaitFirst,
  moreTime,
  needsAnswer,
  saidBack,
  selectManaged,
  selectMine,
  toManagedRequest,
  toMyRequest,
} from '../requests/request-rows.js';
import { watchedBooks } from '../watches/watched-books.js';

const SHOWN = 12;
/** How long an answer to a reader's offer stays in their bell. */
const OFFER_NEWS_DAYS = 30;

export const feedQuery = z.object({ as: z.literal('reader').optional() });
export type FeedQuery = z.infer<typeof feedQuery>;

/*
 * There is no notifications table. The bell reads the requests themselves, so
 * it can never disagree with the desk or the profile.
 */
@Injectable()
export class NotificationsService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  /** Librarians borrow books too, and can look at it as a reader does. */
  async feed(
    person: SessionUser,
    { as }: FeedQuery,
  ): Promise<NotificationFeed> {
    return person.role === 'reader' || as === 'reader'
      ? this.forReader(person)
      : this.forLibrarian();
  }

  /** Requests and offers nobody has answered. Any librarian can clear them. */
  private async forLibrarian(): Promise<NotificationFeed> {
    const [rows, unanswered, offers, offered] = await Promise.all([
      selectManaged(this.db)
        .where(needsAnswer)
        .orderBy(...longestWaitFirst)
        .limit(SHOWN),
      this.db.$count(borrowRequest, needsAnswer),
      selectManagedOffers(this.db)
        .where(isWaitingOffer)
        .orderBy(...oldestFirst)
        .limit(SHOWN),
      this.db.$count(bookOffer, isWaitingOffer),
    ]);
    return {
      unread: unanswered + offered,
      managed: rows.map(toManagedRequest),
      offered: offers.map(toManagedOffer),
      mine: [],
      back: [],
      offers: [],
    };
  }

  /**
   * Books that are back, answers to a reader's requests, books running late, and
   * open requests.
   */
  private async forReader(reader: SessionUser): Promise<NotificationFeed> {
    const seenAt = reader.notificationsSeenAt;
    // Once they say it is back, it is not late as far as they know.
    const isLate = sql`(
      ${borrowRequest.status} = 'lent'
      and ${borrowRequest.dueAt} < now()
      and ${saidBack.status} is distinct from 'pending'
    )`;
    // The last thing that happened to a request, whoever did it.
    const latest = sql<Date>`greatest(
      ${borrowRequest.createdAt},
      ${borrowRequest.respondedAt},
      ${borrowRequest.returnedAt},
      ${moreTime.createdAt},
      ${moreTime.respondedAt},
      ${saidBack.createdAt},
      ${saidBack.respondedAt},
      case when ${isLate} then ${borrowRequest.dueAt} end
    )`;
    // The reader's own doing is not news to them. A librarian checking that a
    // book they gave back is back is.
    const isNews = sql`(
      (
        ${borrowRequest.status} in ('lent', 'declined', 'passed_over')
        or ${saidBack.status} = 'confirmed'
      )
      and greatest(
        ${borrowRequest.respondedAt},
        ${moreTime.respondedAt},
        ${saidBack.respondedAt},
        case when ${isLate} then ${borrowRequest.dueAt} end
      ) > ${seenAt.toISOString()}::timestamptz
    )`;
    const mine = and(
      eq(borrowRequest.readerId, reader.id),
      ne(borrowRequest.status, 'cancelled'),
    );
    // Offers they are waiting to hear about, and answers from the last month.
    const since = new Date(Date.now() - OFFER_NEWS_DAYS * 24 * 60 * 60 * 1000);
    const [rows, news, watched, offers] = await Promise.all([
      selectMine(this.db)
        .where(mine)
        .orderBy(sql`${latest} desc`)
        .limit(SHOWN),
      this.db
        .select({ id: borrowRequest.id })
        .from(borrowRequest)
        .leftJoin(moreTime, isLastAsked)
        .leftJoin(saidBack, isLastSaid)
        .where(and(mine, isNews)),
      watchedBooks(this.db, reader),
      selectOffers(this.db)
        .where(
          and(
            eq(bookOffer.readerId, reader.id),
            or(isWaitingOffer, gt(bookOffer.respondedAt, since)),
          ),
        )
        .orderBy(
          sql`coalesce(${bookOffer.respondedAt}, ${bookOffer.createdAt}) desc`,
        )
        .limit(SHOWN),
    ]);
    const unread = new Set(news.map(({ id }) => id));
    const back = watched.flatMap(({ book, toldAt }) =>
      toldAt ? [{ book, toldAt, unread: new Date(toldAt) > seenAt }] : [],
    );
    // An answer is news. Their own offer is not.
    const answers = offers.map((row) => ({
      ...toOffer(row),
      unread: row.respondedAt !== null && row.respondedAt > seenAt,
    }));
    const isUnread = (item: { unread: boolean }) => item.unread;
    return {
      unread:
        unread.size +
        back.filter(isUnread).length +
        answers.filter(isUnread).length,
      managed: [],
      offered: [],
      mine: rows.map((row) => ({
        ...toMyRequest(row),
        unread: unread.has(row.id),
      })),
      back,
      offers: answers,
    };
  }

  async markSeen(person: SessionUser): Promise<void> {
    await this.db
      .update(user)
      .set({ notificationsSeenAt: new Date() })
      .where(eq(user.id, person.id));
  }
}
