import { sql } from 'drizzle-orm';
import { book, bookOffer, user } from '../database/schema.js';

/**
 * The account of whoever owns a book, if they have one: the reader who offered
 * it, or the person whose confirmed email address is the owner's contact. For a
 * query with `book` in it.
 */
export const ownerId = sql<string | null>`coalesce(
  (
    select offered.reader_id from ${bookOffer} offered
    where offered.book_id = ${book.id}
    limit 1
  ),
  (
    select person.id from ${user} person
    where person.email_verified
      and lower(person.email) = lower(trim(${book.ownerContact}))
    limit 1
  )
)`;
