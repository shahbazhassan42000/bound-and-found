import { and, asc, eq, gt, isNull, or, sql } from 'drizzle-orm';
import type { SessionUser } from '../common/access.js';
import type { WatchedBook } from '../contract.js';
import type { Database } from '../database/client.js';
import { book, bookWatch, location } from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';

/**
 * The books a reader asked to hear about, for the profile and the bell. Ones
 * that came back are first, for two weeks or until someone else asks for them.
 */
export async function watchedBooks(
  db: Database,
  reader: SessionUser,
): Promise<WatchedBook[]> {
  // Books in a city they have left are not theirs to borrow.
  if (reader.locationId === null) return [];
  const rows = await db
    .select({
      id: book.id,
      title: book.title,
      author: book.author,
      coverKey: book.coverKey,
      ownerName: book.ownerName,
      cityName: location.name,
      toldAt: bookWatch.toldAt,
    })
    .from(bookWatch)
    .innerJoin(book, eq(book.id, bookWatch.bookId))
    .innerJoin(location, eq(location.id, book.locationId))
    .where(
      and(
        eq(bookWatch.readerId, reader.id),
        eq(book.locationId, reader.locationId),
        isNull(book.removedAt),
        isNull(book.hiddenAt),
        or(
          and(eq(book.status, 'lent'), isNull(bookWatch.toldAt)),
          and(
            eq(book.status, 'available'),
            gt(bookWatch.toldAt, sql`now() - interval '14 days'`),
          ),
        ),
      ),
    )
    .orderBy(
      sql`${bookWatch.toldAt} desc nulls last`,
      asc(bookWatch.createdAt),
      asc(book.id),
    );
  return rows.map(({ coverKey, toldAt, ...rest }) => ({
    book: { ...rest, coverUrl: pictureUrl(coverKey) },
    toldAt: toldAt?.toISOString() ?? null,
  }));
}
