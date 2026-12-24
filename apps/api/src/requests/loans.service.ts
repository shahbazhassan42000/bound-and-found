import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { idParam } from '../books/books.schema.js';
import { pageNumber } from '../common/search.js';
import type { Loan, Page } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { book, borrowRequest, loanReview, user } from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';
import { daysLate } from './loan-dates.js';
import {
  isDisputed,
  photoRows,
  reviewColumns,
  toManagedReview,
  toPhotos,
} from './review-rows.js';

const PAGE_SIZE = 20;

export const loansQuery = z.object({
  book: idParam.optional(),
  reader: z.string().max(100).optional(),
  /** Only those whose owner disagrees with what a librarian said. */
  disputed: z.stringbool().default(false),
  page: pageNumber,
});
export type LoansQuery = z.infer<typeof loansQuery>;

const lender = alias(user, 'lender');

/** Every time a book was lent, out now or brought back, newest first. */
@Injectable()
export class LoansService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async list({
    book: bookId,
    reader,
    disputed,
    page,
  }: LoansQuery): Promise<Page<Loan>> {
    const where = and(
      inArray(borrowRequest.status, ['lent', 'returned']),
      bookId ? eq(borrowRequest.bookId, bookId) : undefined,
      reader ? eq(borrowRequest.readerId, reader) : undefined,
      disputed
        ? inArray(
            borrowRequest.id,
            this.db
              .select({ id: loanReview.requestId })
              .from(loanReview)
              .where(isDisputed),
          )
        : undefined,
    );
    const [rows, total] = await Promise.all([
      this.db
        .select({
          requestId: borrowRequest.id,
          lentAt: borrowRequest.respondedAt,
          dueAt: borrowRequest.dueAt,
          returnedAt: borrowRequest.returnedAt,
          lentByName: lender.name,
          book: {
            id: book.id,
            title: book.title,
            author: book.author,
            coverKey: book.coverKey,
          },
          reader: { id: user.id, name: user.name },
          review: reviewColumns,
          photos: photoRows,
        })
        .from(borrowRequest)
        .innerJoin(book, eq(book.id, borrowRequest.bookId))
        .leftJoin(user, eq(user.id, borrowRequest.readerId))
        .leftJoin(lender, eq(lender.id, borrowRequest.respondedBy))
        .leftJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
        .where(where)
        .orderBy(desc(borrowRequest.respondedAt), desc(borrowRequest.id))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
      this.db.$count(borrowRequest, where),
    ]);
    return {
      items: rows.map(({ lentAt, dueAt, returnedAt, book, review, photos, ...rest }) => {
        const { coverKey, ...facts } = book;
        return {
          ...rest,
          book: { ...facts, coverUrl: pictureUrl(coverKey) },
          lentAt: lentAt!.toISOString(),
          dueAt: dueAt!.toISOString(),
          returnedAt: returnedAt?.toISOString() ?? null,
          daysLate: daysLate(dueAt!, returnedAt),
          review: toManagedReview(review),
          photos: toPhotos(photos),
        };
      }),
      total,
    };
  }
}
