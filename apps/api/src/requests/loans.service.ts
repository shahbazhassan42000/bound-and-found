import { Injectable } from '@nestjs/common';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { idParam } from '../books/books.schema.js';
import { pageNumber } from '../common/search.js';
import type { Loan, Page } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { book, borrowRequest, user } from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';
import { daysLate } from './loan-dates.js';

const PAGE_SIZE = 20;

export const loansQuery = z.object({
  book: idParam.optional(),
  reader: z.string().max(100).optional(),
  page: pageNumber,
});
export type LoansQuery = z.infer<typeof loansQuery>;

const lender = alias(user, 'lender');

/** Every time a book was lent, out now or brought back, newest first. */
@Injectable()
export class LoansService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  async list({ book: bookId, reader, page }: LoansQuery): Promise<Page<Loan>> {
    const where = and(
      inArray(borrowRequest.status, ['lent', 'returned']),
      bookId ? eq(borrowRequest.bookId, bookId) : undefined,
      reader ? eq(borrowRequest.readerId, reader) : undefined,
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
        })
        .from(borrowRequest)
        .innerJoin(book, eq(book.id, borrowRequest.bookId))
        .leftJoin(user, eq(user.id, borrowRequest.readerId))
        .leftJoin(lender, eq(lender.id, borrowRequest.respondedBy))
        .where(where)
        .orderBy(desc(borrowRequest.respondedAt), desc(borrowRequest.id))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
      this.db.$count(borrowRequest, where),
    ]);
    return {
      items: rows.map(({ lentAt, dueAt, returnedAt, book, ...rest }) => {
        const { coverKey, ...facts } = book;
        return {
          ...rest,
          book: { ...facts, coverUrl: pictureUrl(coverKey) },
          lentAt: lentAt!.toISOString(),
          dueAt: dueAt!.toISOString(),
          returnedAt: returnedAt?.toISOString() ?? null,
          daysLate: daysLate(dueAt!, returnedAt),
        };
      }),
      total,
    };
  }
}
