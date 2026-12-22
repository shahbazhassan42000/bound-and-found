import { ConflictException, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { SessionUser } from '../common/access.js';
import type { WatchedBook } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { bookWatch, borrowRequest } from '../database/schema.js';
import { lockBook, notOnTheirShelves } from '../requests/book-queue.js';
import { watchedBooks } from './watched-books.js';

/** "Tell me when it's back", for a book that is out on loan. */
@Injectable()
export class WatchesService {
  constructor(@InjectDatabase() private readonly db: Database) {}

  mine(reader: SessionUser): Promise<WatchedBook[]> {
    return watchedBooks(this.db, reader);
  }

  /** Under the book's lock, so it cannot come back unnoticed meanwhile. */
  async start(reader: SessionUser, bookId: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { status, locationId, hiddenAt } = await lockBook(tx, bookId);
      if (hiddenAt || locationId !== reader.locationId) {
        throw notOnTheirShelves();
      }
      if (status !== 'lent') {
        throw new ConflictException(
          status === 'available'
            ? 'This book is back on the shelf. You can ask for it now.'
            : 'This book is back, and another reader has already asked for it.',
        );
      }
      const [loan] = await tx
        .select({ readerId: borrowRequest.readerId })
        .from(borrowRequest)
        .where(
          and(
            eq(borrowRequest.bookId, bookId),
            eq(borrowRequest.status, 'lent'),
          ),
        );
      if (loan?.readerId === reader.id) {
        throw new ConflictException('You have this book now');
      }
      await tx
        .insert(bookWatch)
        .values({ bookId, readerId: reader.id })
        .onConflictDoUpdate({
          target: [bookWatch.bookId, bookWatch.readerId],
          // They were told once before, and it has gone out again since.
          set: { toldAt: null },
        });
    });
  }

  async stop(readerId: string, bookId: number): Promise<void> {
    await this.db
      .delete(bookWatch)
      .where(
        and(eq(bookWatch.bookId, bookId), eq(bookWatch.readerId, readerId)),
      );
  }
}
