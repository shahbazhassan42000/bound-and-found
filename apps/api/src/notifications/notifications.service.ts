import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { SessionUser } from '../common/access.js';
import type { NotificationFeed } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  bookOffer,
  borrowRequest,
  helpChat,
  helpMessage,
  helpPresence,
  loanReview,
  user,
} from '../database/schema.js';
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
import { isDisputed } from '../requests/review-rows.js';
import { watchedBooks } from '../watches/watched-books.js';

const SHOWN = 12;
/** How long an answer to a reader's offer stays in their bell. */
const OFFER_NEWS_DAYS = 30;

const isWaitingChat = eq(helpChat.status, 'waiting');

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

  /**
   * Requests, offers and questions nobody has answered. Any librarian can clear
   * them.
   */
  private async forLibrarian(): Promise<NotificationFeed> {
    const [
      rows,
      unanswered,
      offers,
      offered,
      disputes,
      questions,
      asked,
    ] = await Promise.all([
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
      this.db.$count(loanReview, isDisputed),
      this.waitingQuestions(),
      this.db.$count(helpChat, isWaitingChat),
    ]);
    return {
      unread: unanswered + offered + disputes + asked,
      disputes,
      managed: rows.map(toManagedRequest),
      offered: offers.map(toManagedOffer),
      mine: [],
      back: [],
      offers: [],
      questions,
      reply: null,
    };
  }

  /** Readers the bot could not help, with the last thing each of them said. */
  private async waitingQuestions(): Promise<NotificationFeed['questions']> {
    const rows = await this.db
      .select({
        chatId: helpChat.id,
        readerName: user.name,
        text: helpMessage.body,
        since: helpChat.waitingSince,
      })
      .from(helpChat)
      .innerJoin(user, eq(user.id, helpChat.readerId))
      .innerJoin(
        helpMessage,
        sql`${helpMessage.id} = (
          select max(asked.id) from ${helpMessage} asked
          where asked.chat_id = ${helpChat.id} and asked.sender = 'reader'
        )`,
      )
      .where(isWaitingChat)
      .orderBy(asc(helpChat.waitingSince), asc(helpChat.id))
      .limit(SHOWN);
    return rows.map(({ since, ...row }) => ({
      ...row,
      since: (since ?? new Date()).toISOString(),
    }));
  }

  /** The last thing a librarian wrote that this reader has not looked at. */
  private async unseenReply(
    reader: SessionUser,
  ): Promise<NotificationFeed['reply']> {
    const [row] = await this.db
      .select({ at: helpMessage.createdAt, librarianName: user.name })
      .from(helpMessage)
      .innerJoin(helpChat, eq(helpChat.id, helpMessage.chatId))
      .leftJoin(user, eq(user.id, helpMessage.authorId))
      .leftJoin(
        helpPresence,
        and(
          eq(helpPresence.chatId, helpChat.id),
          eq(helpPresence.userId, reader.id),
        ),
      )
      .where(
        and(
          eq(helpChat.readerId, reader.id),
          eq(helpMessage.sender, 'librarian'),
          gt(helpMessage.id, sql`coalesce(${helpPresence.readId}, 0)`),
        ),
      )
      .orderBy(desc(helpMessage.id))
      .limit(1);
    return row
      ? {
          librarianName: row.librarianName,
          at: row.at.toISOString(),
          unread: row.at > reader.notificationsSeenAt,
        }
      : null;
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
    const [rows, news, watched, offers, reply] = await Promise.all([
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
      this.unseenReply(reader),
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
        answers.filter(isUnread).length +
        (reply?.unread ? 1 : 0),
      disputes: 0,
      managed: [],
      offered: [],
      mine: rows.map((row) => ({
        ...toMyRequest(row),
        unread: unread.has(row.id),
      })),
      back,
      offers: answers,
      questions: [],
      reply,
    };
  }

  async markSeen(person: SessionUser): Promise<void> {
    await this.db
      .update(user)
      .set({ notificationsSeenAt: new Date() })
      .where(eq(user.id, person.id));
  }
}
