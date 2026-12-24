import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  and,
  asc,
  countDistinct,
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
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  book,
  bookOffer,
  type BookRow,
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
import { LONGEST_LOAN_DAYS } from '../requests/loan-dates.js';
import { LOW_TRUST, trustOf } from '../trust/trust.js';
import type {
  BookForm,
  CatalogueQuery,
  CopyForm,
  ManageQuery,
  NewBookForm,
} from './books.schema.js';
import {
  isAnotherCopyOf,
  isSameBookAs,
  mostWantedFirst,
  sameBook,
} from './copies.js';
import { ownerId } from './owners.js';
import { titleMatcher } from './same-title.js';

const PAGE_SIZE = 24;
const OUTINGS_LISTED = 5;
const LISTED_AS_SHOWN = 3;

const mine = alias(borrowRequest, 'mine');
const loan = alias(borrowRequest, 'loan');
const adder = alias(user, 'adder');

const freeFirst = sql`case ${book.status} when 'available' then 0 when 'requested' then 1 else 2 end`;
const byTitle = [asc(sql`lower(${book.title})`), asc(book.id)];
/** Free books, then requested ones, then those on loan. Each most wanted first. */
const shelfOrder = [freeFirst, mostWantedFirst, ...byTitle];

/** The reader's own open request for a book, or their loan of it. */
const isMine = (readerId: string) =>
  and(
    eq(mine.bookId, book.id),
    eq(mine.readerId, readerId),
    inArray(mine.status, ['pending', 'lent']),
  );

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

  /**
   * What is on the shelves in the reader's own city, in shelfOrder. A book with
   * several copies is there once: as the one they have or asked for, or else one
   * that is free.
   */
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
    const onePerBook = this.db
      .selectDistinctOn([sameBook], { id: book.id })
      .from(book)
      .leftJoin(mine, isMine(reader.id))
      .where(where)
      .orderBy(
        sameBook,
        sql`${mine.id} is null`,
        freeFirst,
        // One that anyone can borrow, if there is one.
        asc(book.trustedOnly),
        asc(book.id),
      );
    const [rows, [count]] = await Promise.all([
      this.catalogueRows(reader.id)
        .where(inArray(book.id, onePerBook))
        .orderBy(...shelfOrder)
        .limit(PAGE_SIZE)
        .offset((page - 1) * PAGE_SIZE),
      this.db.select({ total: countDistinct(sameBook) }).from(book).where(where),
    ]);
    return { items: rows.map(toCatalogueBook), total: count?.total ?? 0 };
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
    // Whoever owns a book can see it, in whichever city it is.
    const isTheirs = sql`${ownerId} = ${reader.id}`;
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
    const [outings, timesLent, owned, copies, trust, open] = await Promise.all([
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
      this.db.$count(book, and(eq(book.id, id), isTheirs)),
      isOnTheirShelves
        ? this.catalogueRows(reader.id)
            .where(
              and(isAnotherCopyOf(id), isNull(book.removedAt), isOnTheirShelves),
            )
            .orderBy(freeFirst, asc(book.id))
        : [],
      trustOf(this.db, reader.id),
      this.db.$count(
        borrowRequest,
        and(
          eq(borrowRequest.readerId, reader.id),
          inArray(borrowRequest.status, ['pending', 'lent']),
        ),
      ),
    ]);
    const isLow = trust.level === 'low';
    return {
      ...toCatalogueBook(row),
      yours: owned > 0,
      terms: {
        maxDays: isLow ? LOW_TRUST.days : LONGEST_LOAN_DAYS,
        barrier:
          row.trustedOnly && trust.level !== 'trusted'
            ? 'trusted_only'
            : isLow && open >= LOW_TRUST.books
              ? 'one_at_a_time'
              : null,
      },
      timesLent,
      outings: outings.map(({ lentAt, returnedAt }) => ({
        lentAt: lentAt!.toISOString(),
        returnedAt: returnedAt?.toISOString() ?? null,
      })),
      otherCopies: copies
        .map(toCatalogueBook)
        .map(({ id, ownerName, status, myRequest }) => ({
          id,
          ownerName,
          status,
          myRequest,
        })),
    };
  }

  /** Only counts books on the reader's own shelves. Says nothing of the rest. */
  async countOpening(reader: SessionUser, id: number): Promise<void> {
    if (reader.locationId === null) return;
    await this.db
      .update(book)
      .set({
        opens: sql`${book.opens} + 1`,
        // Being looked at does not change a book.
        updatedAt: sql`${book.updatedAt}`,
      })
      .where(
        and(
          eq(book.id, id),
          eq(book.locationId, reader.locationId),
          isNull(book.removedAt),
          isNull(book.hiddenAt),
        ),
      );
  }

  private catalogueRows(readerId: string) {
    return this.db
      .select({
        id: book.id,
        title: book.title,
        author: book.author,
        coverKey: book.coverKey,
        borrowDays: book.borrowDays,
        trustedOnly: book.trustedOnly,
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
        copies: sql<number>`(
          select count(*)::int from ${book} same
          where coalesce(same.copy_of, same.id) = ${sameBook}
            and same.location_id = ${book.locationId}
            and same.removed_at is null
            and same.hidden_at is null
        )`,
      })
      .from(book)
      .innerJoin(location, eq(location.id, book.locationId))
      .leftJoin(mine, isMine(readerId))
      .$dynamic();
  }

  /* ----------------------------- librarians ---------------------------- */

  /** Every copy has a row of its own here, since each has its own owner. */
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
        .orderBy(...shelfOrder)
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
    if (!row) throw noLongerListed();
    return toManagedBook(row);
  }

  /** The other copies of a book, in every city, oldest first. */
  async otherCopies(id: number): Promise<ManagedBook[]> {
    const rows = await this.managedRows()
      .where(and(isAnotherCopyOf(id), isNull(book.removedAt)))
      .orderBy(asc(book.id));
    return rows.map(toManagedBook);
  }

  /**
   * Books already listed by this title, or by one that is spelled almost the
   * same. The closest come first. One with several copies is there once.
   */
  async listedAs(title: string): Promise<ManagedBook[]> {
    const firstCopies = await this.db
      .selectDistinctOn([sameBook], { id: book.id, title: book.title })
      .from(book)
      .where(isNull(book.removedAt))
      .orderBy(sameBook, asc(book.id));
    const slipsTo = titleMatcher(title);
    const slips = new Map<number, number>();
    for (const listed of firstCopies) {
      const count = slipsTo(listed.title);
      if (count !== null) slips.set(listed.id, count);
    }
    if (slips.size === 0) return [];
    const rows = await this.managedRows()
      .where(inArray(book.id, [...slips.keys()]))
      .orderBy(mostWantedFirst, ...byTitle);
    return rows
      .sort((a, b) => slips.get(a.id)! - slips.get(b.id)!)
      .slice(0, LISTED_AS_SHOWN)
      .map(toManagedBook);
  }

  private managedRows() {
    return this.db
      .select({
        id: book.id,
        title: book.title,
        author: book.author,
        coverKey: book.coverKey,
        borrowDays: book.borrowDays,
        trustedOnly: book.trustedOnly,
        ownerName: book.ownerName,
        ownerContact: book.ownerContact,
        status: book.status,
        hiddenAt: book.hiddenAt,
        addedAt: book.createdAt,
        addedByName: adder.name,
        city: { id: location.id, name: location.name },
        copies: sql<number>`(
          select count(*)::int from ${book} same
          where coalesce(same.copy_of, same.id) = ${sameBook}
            and same.removed_at is null
        )`,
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
    let shelved: Shelved;
    try {
      shelved = await this.shelve(librarian, form, async () => ({
        ...whatItIs(form),
        coverKey,
      }));
    } catch (error) {
      if (coverKey) await this.pictures.remove(coverKey);
      throw error;
    }
    return this.announce(librarian, shelved);
  }

  /** Adds someone else's copy of a book that is already listed. */
  async addCopy(
    librarian: SessionUser,
    id: number,
    form: CopyForm,
  ): Promise<ManagedBook> {
    const shelved = await this.shelve(librarian, form, async (tx) => {
      // Locked, so that an edit cannot change the cover in between.
      const [source] = await tx
        .select({
          title: book.title,
          author: book.author,
          coverKey: book.coverKey,
          copyOf: sameBook,
        })
        .from(book)
        .where(and(eq(book.id, id), isNull(book.removedAt)))
        .for('update');
      if (!source) throw noLongerListed();
      return source;
    });
    return this.announce(librarian, shelved);
  }

  /** Puts a book in the library, and answers the offer it came from. */
  private async shelve(
    librarian: SessionUser,
    form: CopyForm,
    describe: (
      tx: Transaction,
    ) => Promise<
      Pick<BookRow, 'title' | 'author' | 'coverKey'> & { copyOf?: number }
    >,
  ): Promise<Shelved> {
    const { offerId } = form;
    const city = await this.locations.findOrCreate(form.city);
    return this.db.transaction(async (tx) => {
      const offer = offerId ? await lockOffer(tx, offerId) : undefined;
      const [row] = await tx
        .insert(book)
        .values({
          ...(await describe(tx)),
          ...whoseItIs(form, city.id),
          addedBy: librarian.id,
        })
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
    });
  }

  /** Tells the reader who offered it, and the admins. */
  private async announce(
    librarian: SessionUser,
    { id, offeredBy }: Shelved,
  ): Promise<ManagedBook> {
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

  /**
   * The title, author and cover change on every copy of the book. The owner, the
   * city and the borrowing time are this copy's own.
   */
  async edit(
    id: number,
    form: BookForm,
    upload?: Buffer,
  ): Promise<ManagedBook> {
    // Say so before storing a cover for nothing.
    await this.managedBook(id);

    const newKey = await this.storeCover(form, upload);
    let oldKey: string | null;
    try {
      const city = await this.locations.findOrCreate(form.city);
      oldKey = await this.db.transaction(async (tx) => {
        const copies = await tx
          .select({
            id: book.id,
            coverKey: book.coverKey,
            removedAt: book.removedAt,
          })
          .from(book)
          .where(isSameBookAs(id))
          .orderBy(asc(book.id))
          .for('update');
        const before = copies.find((copy) => copy.id === id);
        if (!before || before.removedAt) throw noLongerListed();

        const coverKey = newKey ?? (form.removeCover ? null : before.coverKey);
        await tx
          .update(book)
          .set({ ...whatItIs(form), coverKey })
          .where(isSameBookAs(id));
        await tx
          .update(book)
          .set(whoseItIs(form, city.id))
          .where(eq(book.id, id));
        return before.coverKey === coverKey ? null : before.coverKey;
      });
    } catch (error) {
      if (newKey) await this.pictures.remove(newKey);
      throw error;
    }
    if (oldKey) await this.pictures.remove(oldKey);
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

/** A book that was just added, and the reader who had offered it. */
interface Shelved {
  id: number;
  offeredBy?: { name: string; email: string };
}

const noLongerListed = () =>
  new NotFoundException('That book is no longer listed');

/** The same on every copy of a book. */
const whatItIs = ({ title, author }: BookForm) => ({ title, author });

/** Each copy's own. */
const whoseItIs = (
  { ownerName, ownerContact, borrowDays, trustedOnly }: Omit<CopyForm, 'offerId'>,
  locationId: number,
) => ({ ownerName, ownerContact, borrowDays, trustedOnly, locationId });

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
