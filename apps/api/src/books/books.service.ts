import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { SessionUser } from '../common/access.js';
import { isOverdue } from '../common/dates.js';
import type { CatalogueBook, ManagedBook, Page } from '../contract.js';
import { downloadCover } from '../covers/remote-cover.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { book, borrowRequest, location, user } from '../database/schema.js';
import { LocationsService } from '../locations/locations.service.js';
import { Mailer } from '../mail/mailer.js';
import { requestDeclined } from '../mail/templates.js';
import { PictureStorage, pictureUrl } from '../pictures/picture-storage.js';
import { closePending, lockBook } from '../requests/book-queue.js';
import type { BookForm, CatalogueQuery, ManageQuery } from './books.schema.js';

export const PAGE_SIZE = 24;

const mine = alias(borrowRequest, 'mine');
const loan = alias(borrowRequest, 'loan');

const shelfOrder = [
  sql`case ${book.status} when 'available' then 0 when 'requested' then 1 else 2 end`,
  asc(sql`lower(${book.title})`),
  asc(book.id),
];

/** % and _ are wildcards in LIKE. Someone searching for them means them. */
const contains = (term: string) =>
  `%${term.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;

const matches = (q: string | undefined) =>
  q
    ? or(ilike(book.title, contains(q)), ilike(book.author, contains(q)))
    : undefined;

@Injectable()
export class BooksService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly locations: LocationsService,
    private readonly pictures: PictureStorage,
    private readonly mailer: Mailer,
  ) {}

  /* ------------------------------ readers ------------------------------ */

  /** Books in the reader's own city. Nothing from anywhere else. */
  async catalogue(
    reader: SessionUser,
    { q, status, page }: CatalogueQuery,
  ): Promise<Page<CatalogueBook>> {
    if (reader.locationId === null) {
      throw new ConflictException({
        statusCode: 409,
        code: 'CITY_REQUIRED',
        message: 'Choose your city to see the books near you',
      });
    }
    const where = and(
      isNull(book.removedAt),
      eq(book.locationId, reader.locationId),
      status && eq(book.status, status),
      matches(q),
    );
    const [rows, total] = await Promise.all([
      this.catalogueRows(reader.id)
        .where(where)
        .orderBy(...shelfOrder)
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
      this.db.$count(book, where),
    ]);
    return { items: rows.map(toCatalogueBook), total };
  }

  /** One book, if it is in the reader's city or they already have it. */
  async forReader(reader: SessionUser, id: number): Promise<CatalogueBook> {
    const [row] = await this.catalogueRows(reader.id).where(
      and(eq(book.id, id), isNull(book.removedAt)),
    );
    if (!row || (row.city.id !== reader.locationId && row.requestId === null)) {
      throw new NotFoundException('That book is not on the shelves in your city');
    }
    return toCatalogueBook(row);
  }

  private catalogueRows(readerId: string) {
    return this.db
      .select({
        id: book.id,
        title: book.title,
        author: book.author,
        coverKey: book.coverKey,
        borrowDays: book.borrowDays,
        ownerName: book.ownerName,
        status: book.status,
        city: { id: location.id, name: location.name },
        requestId: mine.id,
        requestStatus: mine.status,
      })
      .from(book)
      .innerJoin(location, eq(location.id, book.locationId))
      .leftJoin(
        mine,
        and(
          eq(mine.bookId, book.id),
          eq(mine.readerId, readerId),
          inArray(mine.status, ['pending', 'lent']),
        ),
      )
      .$dynamic();
  }

  /* ----------------------------- librarians ---------------------------- */

  async managed({
    q,
    status,
    city,
    page,
  }: ManageQuery): Promise<Page<ManagedBook>> {
    const where = and(
      isNull(book.removedAt),
      status && eq(book.status, status),
      city ? eq(book.locationId, city) : undefined,
      matches(q),
    );
    const [rows, total] = await Promise.all([
      this.managedRows()
        .where(where)
        .orderBy(asc(sql`lower(${book.title})`), asc(book.id))
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
      this.db.$count(book, where),
    ]);
    return { items: rows.map(toManagedBook), total };
  }

  async managedBook(id: number): Promise<ManagedBook> {
    const [row] = await this.managedRows().where(
      and(eq(book.id, id), isNull(book.removedAt)),
    );
    if (!row) throw new NotFoundException('That book is no longer listed');
    return toManagedBook(row);
  }

  private managedRows() {
    return this.db
      .select({
        id: book.id,
        title: book.title,
        author: book.author,
        coverKey: book.coverKey,
        borrowDays: book.borrowDays,
        ownerName: book.ownerName,
        ownerContact: book.ownerContact,
        status: book.status,
        city: { id: location.id, name: location.name },
        waiting: sql<number>`(
          select count(*)::int from ${borrowRequest} waiting
          where waiting.book_id = ${book.id} and waiting.status = 'pending'
        )`,
        loanId: loan.id,
        loanDueAt: loan.dueAt,
        loanReader: user.name,
      })
      .from(book)
      .innerJoin(location, eq(location.id, book.locationId))
      .leftJoin(loan, and(eq(loan.bookId, book.id), eq(loan.status, 'lent')))
      .leftJoin(user, eq(user.id, loan.readerId))
      .$dynamic();
  }

  async add(
    librarian: SessionUser,
    form: BookForm,
    upload?: Buffer,
  ): Promise<ManagedBook> {
    const coverKey = await this.storeCover(form, upload);
    try {
      const city = await this.locations.findOrCreate(form.city);
      const [added] = await this.db
        .insert(book)
        .values({ ...fields(form, city.id), coverKey, addedBy: librarian.id })
        .returning({ id: book.id });
      return await this.managedBook(added!.id);
    } catch (error) {
      if (coverKey) await this.pictures.remove(coverKey);
      throw error;
    }
  }

  async edit(
    id: number,
    form: BookForm,
    upload?: Buffer,
  ): Promise<ManagedBook> {
    const [before] = await this.db
      .select({ coverKey: book.coverKey })
      .from(book)
      .where(and(eq(book.id, id), isNull(book.removedAt)));
    if (!before) throw new NotFoundException('That book is no longer listed');

    const newKey = await this.storeCover(form, upload);
    const coverKey = newKey ?? (form.removeCover ? null : before.coverKey);
    try {
      const city = await this.locations.findOrCreate(form.city);
      await this.db
        .update(book)
        .set({ ...fields(form, city.id), coverKey })
        .where(eq(book.id, id));
    } catch (error) {
      if (newKey) await this.pictures.remove(newKey);
      throw error;
    }
    if (before.coverKey && before.coverKey !== coverKey) {
      await this.pictures.remove(before.coverKey);
    }
    return this.managedBook(id);
  }

  /**
   * Takes a book off the shelf. Its row stays, so readers can still see what
   * they borrowed, and anyone waiting for it is told.
   */
  async remove(librarian: SessionUser, id: number): Promise<void> {
    const reason = 'This book is no longer in the library.';
    const { removed, waiting } = await this.db.transaction(async (tx) => {
      const locked = await lockBook(tx, id);
      if (locked.status === 'lent') {
        throw new ConflictException(
          'This book is out on loan. Mark it returned before you remove it.',
        );
      }
      const closed = await closePending(tx, id, {
        status: 'declined',
        respondedBy: librarian.id,
        librarianNote: reason,
      });
      await tx
        .update(book)
        .set({ status: 'available', removedAt: new Date() })
        .where(eq(book.id, id));
      return { removed: locked, waiting: closed };
    });
    this.mailer.sendLater(
      waiting.map((reader) => ({
        to: reader.email,
        email: requestDeclined({
          book: removed,
          reader,
          librarianNote: reason,
          librarianName: librarian.name,
        }),
      })),
    );
  }

  private async storeCover(
    form: BookForm,
    upload?: Buffer,
  ): Promise<string | null> {
    if (upload) return this.pictures.save('covers', upload);
    if (form.coverUrl) {
      return this.pictures.save('covers', await downloadCover(form.coverUrl));
    }
    return null;
  }
}

function fields(form: BookForm, locationId: number) {
  return {
    title: form.title,
    author: form.author,
    ownerName: form.ownerName,
    ownerContact: form.ownerContact,
    borrowDays: form.borrowDays,
    locationId,
  };
}

type CatalogueRow = Awaited<
  ReturnType<BooksService['catalogueRows']>
>[number];
type ManagedRow = Awaited<ReturnType<BooksService['managedRows']>>[number];

function toCatalogueBook({
  coverKey,
  requestId,
  requestStatus,
  ...rest
}: CatalogueRow): CatalogueBook {
  return {
    ...rest,
    coverUrl: pictureUrl(coverKey),
    myRequest:
      requestId !== null &&
      (requestStatus === 'pending' || requestStatus === 'lent')
        ? { id: requestId, status: requestStatus }
        : null,
  };
}

function toManagedBook({
  coverKey,
  loanId,
  loanDueAt,
  loanReader,
  ...rest
}: ManagedRow): ManagedBook {
  return {
    ...rest,
    coverUrl: pictureUrl(coverKey),
    loan:
      loanId !== null && loanDueAt && loanReader !== null
        ? {
            requestId: loanId,
            readerName: loanReader,
            dueAt: loanDueAt.toISOString(),
            overdue: isOverdue(loanDueAt, 'lent'),
          }
        : null,
  };
}
