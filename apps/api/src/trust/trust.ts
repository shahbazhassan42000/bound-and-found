import { eq, type SQL, sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import type { Trust } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import {
  book,
  bookOffer,
  borrowRequest,
  loanReview,
  user,
} from '../database/schema.js';

/*
 * How far a borrower can be trusted with a book. It is worked out each time from
 * what happened, never stored, so correcting a remark corrects this too.
 */

export const POINTS = {
  onTime: 1,
  late: -1,
  good: 1,
  damaged: -3,
  lost: -5,
  /** In place of those two, once the reader has put it right. */
  settled: -1,
  /** For each book of their own that the club has. */
  lending: 3,
};
const TRUSTED_FROM = 10;

/** What someone with low trust can ask for. A librarian can still give more. */
export const LOW_TRUST = { books: 1, days: 14 };

/** Null for someone who has not brought back or lent a book yet. */
export const trustPoints = (readerId: PgColumn): SQL<number | null> => sql`(
  select sum(mark.points)::int from (
    select case
        when review.condition = 'lost' then 0
        when past.returned_at > past.due_at then ${POINTS.late}::int
        else ${POINTS.onTime}::int
      end + case review.condition
        when 'good' then ${POINTS.good}::int
        when 'worn' then 0
        else case
          when review.settled_as is not null then ${POINTS.settled}::int
          when review.condition = 'damaged' then ${POINTS.damaged}::int
          when review.condition = 'lost' then ${POINTS.lost}::int
          else 0
        end
      end as points
    from ${borrowRequest} past
    left join ${loanReview} review on review.request_id = past.id
    where past.reader_id = ${readerId} and past.status = 'returned'
    union all
    select ${POINTS.lending}::int
    from ${bookOffer} offered
    inner join ${book} theirs on theirs.id = offered.book_id
    where offered.reader_id = ${readerId}
      and offered.status = 'listed'
      and theirs.removed_at is null
  ) mark
)`;

export const toTrust = (points: number | null): Trust => ({
  points: points ?? 0,
  level:
    points === null
      ? 'new'
      : points < 0
        ? 'low'
        : points >= TRUSTED_FROM
          ? 'trusted'
          : 'good',
});

/** One person's, as it is now. */
export async function trustOf(
  db: Database | Transaction,
  readerId: string,
): Promise<Trust> {
  const [row] = await db
    .select({ points: trustPoints(user.id) })
    .from(user)
    // Joined to nothing, a column would lose the name of its table.
    .leftJoin(borrowRequest, sql`false`)
    .where(eq(user.id, readerId));
  return toTrust(row?.points ?? null);
}
