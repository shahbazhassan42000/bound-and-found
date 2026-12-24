import { Injectable } from '@nestjs/common';
import { and, asc, eq, ilike, inArray, or, type SQL, sql } from 'drizzle-orm';
import { z } from 'zod';
import { isOverdue } from '../common/dates.js';
import { contains, pageNumber, searchTerm } from '../common/search.js';
import type { Page, ReaderSummary } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  book,
  borrowRequest,
  location,
  profile,
  user,
} from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';
import { toTrust, trustPoints } from '../trust/trust.js';

const PAGE_SIZE = 30;

export const readersQuery = z.object({
  q: searchTerm,
  show: z.enum(['borrowing', 'overdue']).optional(),
  page: pageNumber,
});
export type ReadersQuery = z.infer<typeof readersQuery>;

/** A count over the requests of the person in this row. */
const theirs = (condition: SQL) => sql<number>`(
  select count(*)::int from ${borrowRequest} theirs
  where theirs.reader_id = ${user.id} and ${condition}
)`;

const nextDue = sql`(
  select min(loan.due_at) from ${borrowRequest} loan
  where loan.reader_id = ${user.id} and loan.status = 'lent'
)`;

/**
 * Everyone who can borrow. Librarians are readers too once they have asked for
 * a book. People who never confirmed their address cannot have asked for one.
 */
const borrows = sql`(
  (${user.role} = 'reader' and ${user.emailVerified})
  or exists (
    select 1 from ${borrowRequest} asked where asked.reader_id = ${user.id}
  )
)`;

@Injectable()
export class ReadersService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async list({ q, show, page }: ReadersQuery): Promise<Page<ReaderSummary>> {
    const where = and(
      borrows,
      q
        ? or(
            ilike(user.name, contains(q)),
            ilike(user.email, contains(q)),
            ilike(location.name, contains(q)),
          )
        : undefined,
      show === 'borrowing' ? sql`${nextDue} is not null` : undefined,
      show === 'overdue' ? sql`${nextDue} < now()` : undefined,
    );
    const byName = [asc(sql`lower(${user.name})`), asc(user.id)];
    const [people, [counted]] = await Promise.all([
      this.db
        .select({
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          photoKey: profile.photoKey,
          tag: profile.tag,
          cityName: location.name,
          onHold: sql<boolean>`${user.haltedAt} is not null`,
          points: trustPoints(user.id),
          borrowed: theirs(sql`theirs.status in ('lent', 'returned')`),
          waiting: theirs(sql`theirs.status = 'pending'`),
        })
        .from(user)
        .leftJoin(profile, eq(profile.userId, user.id))
        .leftJoin(location, eq(location.id, user.locationId))
        .where(where)
        .orderBy(...(show ? [sql`${nextDue} asc`, ...byName] : byName))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
      this.db
        .select({ total: sql<number>`count(*)::int` })
        .from(user)
        .leftJoin(location, eq(location.id, user.locationId))
        .where(where),
    ]);

    const loans = await this.loansOf(people.map(({ id }) => id));
    return {
      items: people.map(({ photoKey, points, ...person }) => ({
        ...person,
        trust: toTrust(points),
        photoUrl: pictureUrl(photoKey),
        loans: loans.get(person.id) ?? [],
      })),
      total: counted?.total ?? 0,
    };
  }

  private async loansOf(readers: string[]) {
    const rows = await this.db
      .select({
        readerId: borrowRequest.readerId,
        requestId: borrowRequest.id,
        bookId: book.id,
        title: book.title,
        dueAt: borrowRequest.dueAt,
      })
      .from(borrowRequest)
      .innerJoin(book, eq(book.id, borrowRequest.bookId))
      .where(
        and(
          eq(borrowRequest.status, 'lent'),
          inArray(borrowRequest.readerId, readers),
        ),
      )
      .orderBy(asc(borrowRequest.dueAt), asc(borrowRequest.id));
    const loans = new Map<string, ReaderSummary['loans']>();
    for (const { readerId, dueAt, ...loan } of rows) {
      const list = loans.get(readerId!) ?? [];
      list.push({
        ...loan,
        dueAt: dueAt!.toISOString(),
        overdue: isOverdue(dueAt, 'lent'),
      });
      loans.set(readerId!, list);
    }
    return loans;
  }
}
