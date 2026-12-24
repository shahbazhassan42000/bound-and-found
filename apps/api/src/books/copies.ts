import { and, desc, eq, ne, type SQL, sql } from 'drizzle-orm';
import { book, borrowRequest } from '../database/schema.js';

/*
 * The library can have several copies of a book, each with an owner of its own.
 * Every copy is a row in `book`, with its own loans and queue, and points at the
 * first one that was added. The title, author and cover are the same on them all.
 */

/** The same for every copy of one book, and different for any other. */
export const sameBook = sql<number>`coalesce(${book.copyOf}, ${book.id})`;

/** Every copy of the book that `id` is a copy of, itself included. */
export const isSameBookAs = (id: number) =>
  eq(
    sameBook,
    sql`(
      select coalesce(source.copy_of, source.id) from ${book} source
      where source.id = ${id}
    )`,
  );

export const isAnotherCopyOf = (id: number) =>
  and(isSameBookAs(id), ne(book.id, id));

/** Asking for a book says more about it than having a look. */
const LOOKS_PER_REQUEST = 5;

/**
 * Books that are asked for and opened the most come first. Copies count
 * together, so a new one stands where the others do. A request that was
 * cancelled does not count.
 */
export const mostWantedFirst = desc(sql`(
  select sum(same.opens + ${LOOKS_PER_REQUEST} * (
    select count(*) from ${borrowRequest} asked
    where asked.book_id = same.id and asked.status <> 'cancelled'
  ))
  from ${book} same
  where coalesce(same.copy_of, same.id) = ${sameBook}
)`);

/** A title without its case, its punctuation or the "The" in front. */
const bare = (title: SQL) => sql`regexp_replace(
  regexp_replace(lower(${title}), '^[[:space:]]*(the|an?)[[:space:]]+', ''),
  '[[:space:][:punct:]‘’“”–—]+', '', 'g'
)`;
const withoutSubtitle = (title: SQL) => sql`split_part(${title}, ':', 1)`;

/**
 * Whether a book goes by this title, however it was typed. "Sapiens" is also
 * "Sapiens: A Brief History", but two different subtitles are two books.
 */
export function goesBy(typed: string) {
  const listed = sql`${book.title}`;
  const title = sql`${typed}::text`;
  return sql`${bare(title)} <> '' and (
    ${bare(listed)} = ${bare(title)}
    or ${bare(withoutSubtitle(listed))} = ${bare(title)}
    or ${bare(listed)} = ${bare(withoutSubtitle(title))}
  )`;
}
