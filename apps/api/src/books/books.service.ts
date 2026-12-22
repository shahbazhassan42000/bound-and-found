import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { librariansWanting } from '../alerts/who-wants.js';
import type { SessionUser } from '../common/access.js';
import { isOverdue } from '../common/dates.js';
import { contains } from '../common/search.js';
import type {
  BookPage,
  CatalogueBook,
  ManagedBook,
  Page,
} from '../contract.js';
import { downloadCover } from '../covers/remote-cover.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  book,
  bookOffer,
  bookWatch,
  borrowRequest,
  location,
  user,
} from '../database/schema.js';
import { LocationsService } from '../locations/locations.service.js';
import { Mailer } from '../mail/mailer.js';
import {
  bookBack,
  newBook,
  offerListed,
  requestDeclined,
} from '../mail/templates.js';
import { lockOffer } from '../offers/offer-rows.js';
import { PictureStorage, pictureUrl } from '../pictures/picture-storage.js';
import {
  claimWatchers,
  closePending,
  lockBook,
  notOnTheirShelves,
} from '../requests/book-queue.js';
import type {
  BookForm,
  CatalogueQuery,
  ManageQuery,
  NewBookForm,
} from './books.schema.js';

const PAGE_SIZE = 24;
const OUTINGS_LISTED = 5;

const mine = alias(borrowRequest, 'mine');
const loan = alias(borrowRequest, 'loan');
const adder = alias(user, 'adder');

const shelfOrder = [
  sql`case ${book.status} when 'available' then 0 when 'requested' then 1 else 2 end`,
  asc(sql`lower(${book.title})`),
  asc(book.id),
];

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

  /** What is on the shelves in the reader's own city. */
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
      isNull(book.hiddenAt),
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

  /**
   * One book, if it is on the shelves in the reader's city. If they have it or
   * have asked for it, they can see it wherever it is.
   */
  async forReader(reader: SessionUser, id: number): Promise<BookPage> {
    const isOnTheirShelves =
      reader.locationId !== null
        ? and(isNull(book.hiddenAt), eq(book.locationId, reader.locationId))
        : undefined;
    // Whoever offered a book can see it, in whichever city it is.
    const isTheirs = sql<boolean>`exists (
      select 1 from ${bookOffer} offer
      where offer.book_id = ${book.id} and offer.reader_id = ${reader.id}
    )`;
    const [row] = await this.catalogueRows(reader.id).where(
      and(
        eq(book.id, id),
        isNull(book.removedAt),
        or(isOnTheirShelves, isNotNull(mine.id), isTheirs),
      ),
    );
    if (!row) throw notOnTheirShelves();

    const wasLent = and(
      eq(borrowRequest.bookId, id),
      inArray(borrowRequest.status, ['lent', 'returned']),
    );
    const [outings, timesLent, offered] = await Promise.all([
      this.db
        .select({
          lentAt: borrowRequest.respondedAt,
          returnedAt: borrowRequest.returnedAt,
        })
        .from(borrowRequest)
        .where(wasLent)
        .orderBy(desc(borrowRequest.respondedAt), desc(borrowRequest.id))
        .limit(OUTINGS_LISTED),
      this.db.$count(borrowRequest, wasLent),
      this.db.$count(
        bookOffer,
        and(eq(bookOffer.bookId, id), eq(bookOffer.readerId, reader.id)),
      ),
    ]);
    return {
      ...toCatalogueBook(row),
      yours: offered > 0,
      timesLent,
      outings: outings.map(({ lentAt, returnedAt }) => ({
        lentAt: lentAt!.toISOString(),
        returnedAt: returnedAt?.toISOString() ?? null,
      })),
    };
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
        watching: sql<boolean>`exists (
          select 1 from ${bookWatch} watch
          where watch.book_id = ${book.id}
            and watch.reader_id = ${readerId}
            and watch.told_at is null
        )`,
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
      status === 'hidden'
        ? isNotNull(book.hiddenAt)
        : status && eq(book.status, status),
      // A hidden book that nobody has is still not there to be borrowed.
      status === 'available' ? isNull(book.hiddenAt) : undefined,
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
        hiddenAt: book.hiddenAt,
        addedAt: book.createdAt,
        addedByName: adder.name,
        city: { id: location.id, name: location.name },
        waiting: sql<number>`(
          select count(*)::int from ${borrowRequest} waiting
          where waiting.book_id = ${book.id} and waiting.status = 'pending'
        )`,
        loanId: loan.id,
        loanDueAt: loan.dueAt,
        loanReader: { id: user.id, name: user.name },
      })
      .from(book)
      .innerJoin(location, eq(location.id, book.locationId))
      .leftJoin(adder, eq(adder.id, book.addedBy))
      .leftJoin(loan, and(eq(loan.bookId, book.id), eq(loan.status, 'lent')))
      .leftJoin(user, eq(user.id, loan.readerId))
      .$dynamic();
  }

  /**
   * With an offerId, the book is a reader's offer of their own, and it goes on
   * the shelf once. Another librarian answering it first gets a 409.
   */
  async add(
    librarian: SessionUser,
    form: NewBookForm,
    upload?: Buffer,
  ): Promise<ManagedBook> {
    const { offerId } = form;
    // Say so before copying a cover for nothing.
    if (offerId) await this.db.transaction((tx) => lockOffer(tx, offerId));
    const coverKey = await this.storeCover(form, upload);
    let id: number;
    let offeredBy: { name: string; email: string } | undefined;
    try {
      const city = await this.locations.findOrCreate(form.city);
      ({ id, offeredBy } = await this.db.transaction(async (tx) => {
        const offer = offerId ? await lockOffer(tx, offerId) : undefined;
        const [row] = await tx
          .insert(book)
          .values({ ...fields(form, city.id), coverKey, addedBy: librarian.id })
          .returning({ id: book.id });
        const id = row!.id;
        if (offer) {
          await tx
            .update(bookOffer)
            .set({
              status: 'listed',
              bookId: id,
              respondedAt: new Date(),
              respondedBy: librarian.id,
            })
            .where(eq(bookOffer.id, offer.id));
        }
        return { id, offeredBy: offer?.reader };
      }));
    } catch (error) {
      if (coverKey) await this.pictures.remove(coverKey);
      throw error;
    }

    const added = await this.managedBook(id);
    if (offeredBy) {
      this.mailer.sendLater([
        {
          to: offeredBy.email,
          email: offerListed({
            book: { ...added, cityName: added.city.name },
            reader: offeredBy,
            librarianName: librarian.name,
          }),
        },
      ]);
    }
    const email = newBook({
      book: { ...added, cityName: added.city.name },
      librarian,
    });
    this.mailer.sendLater(
      librariansWanting(
        this.db,
        'newBooks',
        and(eq(user.role, 'admin'), ne(user.id, librarian.id)),
      ).then((admins) => admins.map((to) => ({ to, email }))),
    );
    return added;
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
   * Hides a book from readers, or shows it to them again. Whoever has it keeps
   * it, and requests it already has can still be answered.
   */
  async setHidden(id: number, hidden: boolean): Promise<ManagedBook> {
    const { shown, watchers } = await this.db.transaction(async (tx) => {
      const locked = await lockBook(tx, id);
      await tx
        .update(book)
        .set({ hiddenAt: hidden ? new Date() : null })
        .where(eq(book.id, id));
      // It may have come back while it was hidden, when nobody could be told.
      const isFree =
        !hidden && locked.hiddenAt !== null && locked.status === 'available';
      const watchers = isFree ? await claimWatchers(tx, locked) : [];
      return { shown: locked, watchers };
    });
    this.mailer.sendLater(
      watchers.map((reader) => ({
        to: reader.email,
        email: bookBack({ book: shown, reader }),
      })),
    );
    return this.managedBook(id);
  }

  /**
   * Takes a book out of the library. Its row stays, so readers can still see
   * what they borrowed, and anyone waiting for it is told.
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

type CatalogueRow = Awaited<ReturnType<BooksService['catalogueRows']>>[number];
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
  hiddenAt,
  addedAt,
  loanId,
  loanDueAt,
  loanReader,
  ...rest
}: ManagedRow): ManagedBook {
  return {
    ...rest,
    coverUrl: pictureUrl(coverKey),
    hidden: hiddenAt !== null,
    addedAt: addedAt.toISOString(),
    loan:
      loanId !== null && loanDueAt && loanReader
        ? {
            requestId: loanId,
            reader: loanReader,
            dueAt: loanDueAt.toISOString(),
            overdue: isOverdue(loanDueAt, 'lent'),
          }
        : null,
  };
}
