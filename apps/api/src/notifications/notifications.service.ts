import { Injectable } from '@nestjs/common';
import { and, eq, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { SessionUser } from '../common/access.js';
import type { NotificationFeed } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { borrowRequest, user } from '../database/schema.js';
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

  /** Requests nobody has answered. Any librarian can clear them. */
  private async forLibrarian(): Promise<NotificationFeed> {
    const [rows, unread] = await Promise.all([
      selectManaged(this.db)
        .where(needsAnswer)
        .orderBy(...longestWaitFirst)
        .limit(SHOWN),
      this.db.$count(borrowRequest, needsAnswer),
    ]);
    return { unread, managed: rows.map(toManagedRequest), mine: [], back: [] };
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
    const [rows, news, watched] = await Promise.all([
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
    ]);
    const unread = new Set(news.map(({ id }) => id));
    const back = watched.flatMap(({ book, toldAt }) =>
      toldAt ? [{ book, toldAt, unread: new Date(toldAt) > seenAt }] : [],
    );
    return {
      unread: unread.size + back.filter((news) => news.unread).length,
      managed: [],
      mine: rows.map((row) => ({
        ...toMyRequest(row),
        unread: unread.has(row.id),
      })),
      back,
    };
  }

  async markSeen(person: SessionUser): Promise<void> {
    await this.db
      .update(user)
      .set({ notificationsSeenAt: new Date() })
      .where(eq(user.id, person.id));
  }
}
