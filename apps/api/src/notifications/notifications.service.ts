import { Injectable } from '@nestjs/common';
import { and, asc, eq, ne, sql } from 'drizzle-orm';
import type { SessionUser } from '../common/access.js';
import type { NotificationFeed } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { borrowRequest, user } from '../database/schema.js';
import {
  selectManaged,
  selectMine,
  toManagedRequest,
  toMyRequest,
} from '../requests/request-rows.js';

const SHOWN = 12;

/*
 * There is no notifications table. The bell reads the requests themselves, so
 * it can never disagree with the desk or the profile.
 */
@Injectable()
export class NotificationsService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async feed(person: SessionUser): Promise<NotificationFeed> {
    return person.role === 'reader'
      ? this.forReader(person)
      : this.forLibrarian();
  }

  /** Requests nobody has answered. Any librarian can clear them. */
  private async forLibrarian(): Promise<NotificationFeed> {
    const waiting = eq(borrowRequest.status, 'pending');
    const [rows, unread] = await Promise.all([
      selectManaged(this.db)
        .where(waiting)
        .orderBy(asc(borrowRequest.createdAt), asc(borrowRequest.id))
        .limit(SHOWN),
      this.db.$count(borrowRequest, waiting),
    ]);
    return { unread, managed: rows.map(toManagedRequest), mine: [] };
  }

  /** Answers to a reader's requests, books running late, and open requests. */
  private async forReader(reader: SessionUser): Promise<NotificationFeed> {
    const seenAt = reader.notificationsSeenAt;
    const isLate = sql`(${borrowRequest.status} = 'lent' and ${borrowRequest.dueAt} < now())`;
    // The last thing that happened to a request, other than the reader's own
    // doing.
    const latest = sql<Date>`greatest(
      ${borrowRequest.createdAt},
      ${borrowRequest.respondedAt},
      ${borrowRequest.returnedAt},
      case when ${isLate} then ${borrowRequest.dueAt} end
    )`;
    const isNews = sql`(
      ${borrowRequest.status} in ('lent', 'declined', 'passed_over')
      and greatest(
        ${borrowRequest.respondedAt},
        case when ${isLate} then ${borrowRequest.dueAt} end
      ) > ${seenAt.toISOString()}::timestamptz
    )`;
    const mine = and(
      eq(borrowRequest.readerId, reader.id),
      ne(borrowRequest.status, 'cancelled'),
    );
    const [rows, news] = await Promise.all([
      selectMine(this.db)
        .where(mine)
        .orderBy(sql`${latest} desc`)
        .limit(SHOWN),
      this.db
        .select({ id: borrowRequest.id })
        .from(borrowRequest)
        .where(and(mine, isNews)),
    ]);
    const unread = new Set(news.map(({ id }) => id));
    return {
      unread: unread.size,
      managed: [],
      mine: rows.map((row) => ({
        ...toMyRequest(row),
        unread: unread.has(row.id),
      })),
    };
  }

  async markSeen(person: SessionUser): Promise<void> {
    await this.db
      .update(user)
      .set({ notificationsSeenAt: new Date() })
      .where(eq(user.id, person.id));
  }
}
