import { ConflictException, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  notInArray,
  type SQL,
  sql,
} from 'drizzle-orm';
import { librariansWanting } from '../alerts/who-wants.js';
import { isAnotherCopyOf } from '../books/copies.js';
import { ownerId } from '../books/owners.js';
import type { SessionUser } from '../common/access.js';
import type {
  Condition,
  ManagedRequest,
  MyRequest,
  Page,
  PastRequest,
  RequestCounts,
} from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import {
  book as books,
  bookOffer,
  bookWatch,
  borrowRequest,
  givenBack,
  loanExtension,
  loanReview,
  user,
} from '../database/schema.js';
import { Mailer } from '../mail/mailer.js';
import {
  bookBack,
  bookBackToOwner,
  type Email,
  loanConfirmed,
  newRequest,
  requestAccepted,
  requestDeclined,
  requestPassedOver,
  remarkSettled,
  returnRemark,
} from '../mail/templates.js';
import { LOW_TRUST, trustOf } from '../trust/trust.js';
import {
  alreadyAnswered,
  claimWatchers,
  closePending,
  findRequest,
  lockBook,
  lockLoan,
  noSuchRequest,
  notOnTheirShelves,
  refreshStatus,
} from './book-queue.js';
import { dueDate, LONGEST_LOAN_DAYS, returnTime } from './loan-dates.js';
import {
  longestWaitFirst,
  needsAnswer,
  selectManaged,
  selectMine,
  toManagedRequest,
  toMyRequest,
  toPastRequest,
} from './request-rows.js';
import { isDisputed } from './review-rows.js';
import type {
  DeclineForm,
  DueDateForm,
  ManageQuery,
  RequestForm,
  ReturnForm,
  ReviewForm,
  SettleForm,
} from './requests.schema.js';

const PAGE_SIZE = { pending: 200, loans: 200, history: 30 };

@Injectable()
export class RequestsService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly mailer: Mailer,
  ) {}

  /* ------------------------------ readers ------------------------------ */

  async create(
    reader: SessionUser,
    bookId: number,
    form: RequestForm,
  ): Promise<MyRequest> {
    const { id, book, requestedDays, position } = await this.db.transaction(
      async (tx) => {
        const locked = await lockBook(tx, bookId);
        if (locked.hiddenAt || locked.locationId !== reader.locationId) {
          throw notOnTheirShelves();
        }

        const queue = await tx
          .select({ readerId: borrowRequest.readerId })
          .from(borrowRequest)
          .where(
            and(
              eq(borrowRequest.bookId, bookId),
              sql`${borrowRequest.status} in ('pending', 'lent')`,
            ),
          );
        if (queue.some(({ readerId }) => readerId === reader.id)) {
          throw new ConflictException('You have already asked for this book');
        }
        if (locked.status === 'lent') {
          throw new ConflictException(
            'This book is out on loan. Ask again once it is back.',
          );
        }
        const [sameBook] = await tx
          .select({ status: borrowRequest.status })
          .from(borrowRequest)
          .innerJoin(books, eq(books.id, borrowRequest.bookId))
          .where(
            and(
              isAnotherCopyOf(bookId),
              eq(borrowRequest.readerId, reader.id),
              sql`${borrowRequest.status} in ('pending', 'lent')`,
            ),
          )
          .limit(1);
        if (sameBook) {
          throw new ConflictException(
            sameBook.status === 'lent'
              ? 'You already have another copy of this book'
              : 'You have already asked for another copy of this book',
          );
        }
        const longest = await this.longestLoan(tx, reader, bookId);
        const days = form.days ?? Math.min(locked.borrowDays, longest);
        if (days > longest) {
          throw new ConflictException(
            `You can ask for up to ${longest} days for now. Returning books on time and in good condition raises that.`,
          );
        }
        // They came back for it, so there is nothing left to tell them.
        await tx
          .delete(bookWatch)
          .where(
            and(
              eq(bookWatch.bookId, bookId),
              eq(bookWatch.readerId, reader.id),
            ),
          );

        // A second reader can still get here if both had the page open while
        // the book was available. They join the queue behind the first.
        const [added] = await tx
          .insert(borrowRequest)
          .values({
            bookId,
            readerId: reader.id,
            requestedDays: days,
            readerNote: form.note,
            // The moment the lock was won, so the queue is in true order.
            createdAt: sql`clock_timestamp()`,
          })
          .returning({ id: borrowRequest.id });
        await refreshStatus(tx, bookId);
        return {
          id: added!.id,
          book: locked,
          requestedDays: days,
          position: queue.length + 1,
        };
      },
    );

    this.alertLibrarians(
      'newRequests',
      newRequest({
        book,
        reader,
        requestedDays,
        readerNote: form.note,
        position,
      }),
    );
    return this.mineById(reader.id, id);
  }

  /**
   * The longest they can ask to have this book for. Refuses if it is theirs, if
   * its owner only lends it to trusted readers and they are not one, or if they
   * have low trust and another book already.
   */
  private async longestLoan(
    tx: Transaction,
    reader: SessionUser,
    bookId: number,
  ): Promise<number> {
    const [asked] = await tx
      .select({ trustedOnly: books.trustedOnly, ownerId })
      .from(books)
      .innerJoin(user, eq(user.id, reader.id))
      .where(eq(books.id, bookId));
    if (asked?.ownerId === reader.id) {
      throw new ConflictException('This is your own book');
    }
    const { level } = await trustOf(tx, reader.id);
    if (asked?.trustedOnly && level !== 'trusted') {
      throw new ConflictException(
        'Its owner lends this book to trusted readers only',
      );
    }
    if (level !== 'low') return LONGEST_LOAN_DAYS;
    // Two books asked for at once are looked at one after the other.
    await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, reader.id))
      .for('no key update');
    const open = await tx.$count(
      borrowRequest,
      and(
        eq(borrowRequest.readerId, reader.id),
        inArray(borrowRequest.status, ['pending', 'lent']),
      ),
    );
    if (open >= LOW_TRUST.books) {
      throw new ConflictException(
        'You can have one book at a time for now. Returning books on time and in good condition changes that.',
      );
    }
    return LOW_TRUST.days;
  }

  async mine(readerId: string): Promise<MyRequest[]> {
    const rows = await selectMine(this.db)
      .where(eq(borrowRequest.readerId, readerId))
      .orderBy(desc(borrowRequest.createdAt), desc(borrowRequest.id))
      .limit(200);
    return rows.map(toMyRequest);
  }

  /** A reader can change their mind until a librarian answers. */
  async cancel(readerId: string, id: number): Promise<MyRequest> {
    await this.db.transaction(async (tx) => {
      const found = await findRequest(tx, id);
      if (!found || found.readerId !== readerId) throw noSuchRequest();
      await lockBook(tx, found.bookId);
      const cancelled = await tx
        .update(borrowRequest)
        .set({ status: 'cancelled', respondedAt: new Date() })
        .where(
          and(eq(borrowRequest.id, id), eq(borrowRequest.status, 'pending')),
        )
        .returning({ id: borrowRequest.id });
      if (cancelled.length === 0) throw alreadyAnswered();
      await refreshStatus(tx, found.bookId);
    });
    return this.mineById(readerId, id);
  }

  async mineById(readerId: string, id: number): Promise<MyRequest> {
    const [row] = await selectMine(this.db).where(
      and(eq(borrowRequest.id, id), eq(borrowRequest.readerId, readerId)),
    );
    if (!row) throw noSuchRequest();
    return toMyRequest(row);
  }

  /* ----------------------------- librarians ---------------------------- */

  /** Requests to answer, books on loan, or everything that is over. */
  async managed({ view, page }: ManageQuery): Promise<Page<PastRequest>> {
    const { where, order } = {
      pending: { where: needsAnswer, order: longestWaitFirst },
      loans: {
        where: eq(borrowRequest.status, 'lent'),
        order: [asc(borrowRequest.dueAt), asc(borrowRequest.id)],
      },
      history: {
        where: notInArray(borrowRequest.status, ['pending', 'lent']),
        order: [
          desc(
            sql`coalesce(${borrowRequest.returnedAt}, ${borrowRequest.respondedAt})`,
          ),
          desc(borrowRequest.id),
        ],
      },
    }[view];
    const size = PAGE_SIZE[view];
    const [rows, total] = await Promise.all([
      selectManaged(this.db)
        .where(where)
        .orderBy(...order)
        .limit(size)
        .offset((page - 1) * size),
      this.db.$count(borrowRequest, where),
    ]);
    return { items: rows.map(toPastRequest), total };
  }

  async counts(): Promise<RequestCounts> {
    const is = (condition: ReturnType<typeof sql>) =>
      sql<number>`count(*) filter (where ${condition})::int`;
    const [counts] = await this.db
      .select({
        pending: is(needsAnswer),
        lent: is(sql`${borrowRequest.status} = 'lent'`),
        overdue: is(
          sql`${borrowRequest.status} = 'lent' and ${borrowRequest.dueAt} < now()`,
        ),
        offers: sql<number>`(
          select count(*)::int from ${bookOffer}
          where ${bookOffer.status} = 'pending'
        )`,
        disputes: sql<number>`(
          select count(*)::int from ${loanReview} where ${isDisputed}
        )`,
      })
      .from(borrowRequest);
    return (
      counts ?? { pending: 0, lent: 0, overdue: 0, offers: 0, disputes: 0 }
    );
  }

  /**
   * Lends the book to whoever asked first. Everyone else in the queue is told
   * that an earlier reader got it.
   */
  async accept(
    librarian: SessionUser,
    id: number,
    form: DueDateForm,
  ): Promise<ManagedRequest> {
    const dueAt = dueDate(form.dueOn);

    const { book, reader, passedOver } = await this.db.transaction(
      async (tx) => {
        const found = await findRequest(tx, id);
        if (!found) throw noSuchRequest();
        const locked = await lockBook(tx, found.bookId);

        const [first] = await tx
          .select({ id: borrowRequest.id })
          .from(borrowRequest)
          .where(
            and(
              eq(borrowRequest.bookId, found.bookId),
              eq(borrowRequest.status, 'pending'),
            ),
          )
          .orderBy(asc(borrowRequest.createdAt), asc(borrowRequest.id))
          .limit(1);
        const current = await findRequest(tx, id);
        if (current?.status !== 'pending') throw alreadyAnswered();
        if (first?.id !== id) {
          throw new ConflictException(
            'Another reader asked for this book first. Answer their request before this one.',
          );
        }

        await tx
          .update(borrowRequest)
          .set({
            status: 'lent',
            respondedAt: new Date(),
            respondedBy: librarian.id,
            librarianNote: form.note,
            dueAt,
          })
          .where(eq(borrowRequest.id, id));
        const others = await closePending(tx, found.bookId, {
          status: 'passed_over',
          respondedBy: librarian.id,
        });
        await refreshStatus(tx, found.bookId);
        return { book: locked, reader: found.reader, passedOver: others };
      },
    );

    this.mailer.sendLater([
      {
        to: reader.email,
        email: requestAccepted({
          book,
          reader,
          dueAt,
          librarianNote: form.note,
          librarianName: librarian.name,
        }),
      },
      ...passedOver.map((other) => ({
        to: other.email,
        email: requestPassedOver({ book, reader: other }),
      })),
    ]);
    this.alertLibrarians(
      'loans',
      loanConfirmed({ book, reader, dueAt }),
      eq(user.id, librarian.id),
    );
    return this.managedById(id);
  }

  async decline(
    librarian: SessionUser,
    id: number,
    form: DeclineForm,
  ): Promise<ManagedRequest> {
    const { book, reader } = await this.db.transaction(async (tx) => {
      const found = await findRequest(tx, id);
      if (!found) throw noSuchRequest();
      const locked = await lockBook(tx, found.bookId);
      const declined = await tx
        .update(borrowRequest)
        .set({
          status: 'declined',
          respondedAt: new Date(),
          respondedBy: librarian.id,
          librarianNote: form.note,
        })
        .where(
          and(eq(borrowRequest.id, id), eq(borrowRequest.status, 'pending')),
        )
        .returning({ id: borrowRequest.id });
      if (declined.length === 0) throw alreadyAnswered();
      await refreshStatus(tx, found.bookId);
      return { book: locked, reader: found.reader };
    });

    this.mailer.sendLater([
      {
        to: reader.email,
        email: requestDeclined({
          book,
          reader,
          librarianNote: form.note,
          librarianName: librarian.name,
        }),
      },
    ]);
    return this.managedById(id);
  }

  /**
   * Puts the book back on the shelf, and tells whoever was waiting for it. If
   * the reader said they gave it back, this is the answer, and their day is the
   * one it came back unless the librarian gives another. With `answering`, it
   * is only that answer: if someone else has answered already, nothing changes.
   * A lost book ends its loan too, but is hidden, and nobody is told it is back.
   */
  async markReturned(
    librarian: SessionUser,
    id: number,
    { returnedOn, condition, note }: ReturnForm,
    { answering = false } = {},
  ): Promise<ManagedRequest> {
    const { book, reader, watchers } = await this.db.transaction(async (tx) => {
      const loan = await lockLoan(tx, id);
      const [said] = await tx
        .update(givenBack)
        .set({
          status: 'confirmed',
          respondedAt: new Date(),
          respondedBy: librarian.id,
        })
        .where(
          and(eq(givenBack.requestId, id), eq(givenBack.status, 'pending')),
        )
        .returning({ on: givenBack.backOn });
      if (answering && !said) throw alreadyAnswered();
      await tx
        .update(borrowRequest)
        .set({
          status: 'returned',
          returnedAt: returnTime(returnedOn ?? said?.on, loan.lentAt),
        })
        .where(eq(borrowRequest.id, id));
      // They no longer need the time they were asking for.
      await tx
        .delete(loanExtension)
        .where(
          and(
            eq(loanExtension.requestId, id),
            eq(loanExtension.status, 'pending'),
          ),
        );
      await refreshStatus(tx, loan.book.id);
      if (condition) {
        await saveReview(tx, librarian, id, { condition, note }, true);
        if (condition === 'lost') await hide(tx, loan.book.id);
      }
      // Nobody can ask for a hidden book. They hear once it is shown again.
      const watchers =
        loan.book.hiddenAt || condition === 'lost'
          ? []
          : await claimWatchers(tx, loan.book);
      return { ...loan, watchers };
    });
    if (condition) {
      this.tellOfRemark(librarian, book, reader, { condition, note });
    }
    this.tellOwner(librarian, book.id, {
      condition: condition ?? null,
      note,
    });

    this.mailer.sendLater(
      watchers.map((reader) => ({
        to: reader.email,
        email: bookBack({ book, reader }),
      })),
    );
    return this.managedById(id);
  }

  /**
   * Says how a book came back after its loan is over, or corrects it. A lost book
   * is hidden. One that turned up stays hidden until a librarian shows it.
   */
  async review(
    librarian: SessionUser,
    id: number,
    form: ReviewForm,
  ): Promise<ManagedRequest> {
    const { book, reader, changed, disputed } = await this.db.transaction(async (tx) => {
      const found = await findRequest(tx, id);
      if (!found) throw noSuchRequest();
      // It may have been removed since, so this is not lockBook.
      const [locked] = await tx
        .select({ id: books.id, title: books.title, author: books.author })
        .from(books)
        .where(eq(books.id, found.bookId))
        .for('update');
      const [loan] = await tx
        .select({
          status: borrowRequest.status,
          lentAt: borrowRequest.respondedAt,
          condition: loanReview.condition,
          disputed: sql<boolean>`coalesce(${isDisputed}, false)`,
        })
        .from(borrowRequest)
        .leftJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
        .where(eq(borrowRequest.id, id));
      if (loan?.status !== 'returned') {
        throw new ConflictException('This book has not come back yet');
      }
      if (form.condition === 'lost') {
        const [since] = await tx
          .select({ id: borrowRequest.id })
          .from(borrowRequest)
          .where(
            and(
              eq(borrowRequest.bookId, found.bookId),
              sql`${borrowRequest.status} in ('lent', 'returned')`,
              gt(borrowRequest.respondedAt, loan.lentAt!),
            ),
          )
          .limit(1);
        if (since) {
          throw new ConflictException(
            'This book has been lent again since, so it was not lost then',
          );
        }
        await hide(tx, found.bookId);
      }
      const changed = loan.condition !== form.condition;
      await saveReview(tx, librarian, id, form, changed);
      return {
        book: locked!,
        reader: found.reader,
        changed,
        disputed: loan.disputed,
      };
    });
    if (changed) this.tellOfRemark(librarian, book, reader, form);
    // An owner who disagreed hears that someone has looked again.
    if (changed || disputed) this.tellOwner(librarian, book.id, form);
    return this.managedById(id);
  }

  /** The reader put it right. Most of what it cost them comes back. */
  async settle(
    librarian: SessionUser,
    id: number,
    form: SettleForm,
  ): Promise<ManagedRequest> {
    const settled = await this.db
      .update(loanReview)
      .set({
        settledAs: form.as,
        settledNote: form.note,
        settledAt: new Date(),
        settledBy: librarian.id,
      })
      .where(
        and(
          eq(loanReview.requestId, id),
          inArray(loanReview.condition, ['damaged', 'lost']),
        ),
      )
      .returning({ requestId: loanReview.requestId });
    if (settled.length === 0) {
      throw new ConflictException(
        'Only a damaged or lost book has something to put right',
      );
    }
    const request = await this.managedById(id);
    if (request.reader) {
      this.mailer.sendLater([
        {
          to: request.reader.email,
          email: remarkSettled({
            book: request.book,
            reader: request.reader,
            as: form.as,
            librarianNote: form.note,
            librarianName: librarian.name,
          }),
        },
      ]);
    }
    return request;
  }

  async unsettle(id: number): Promise<ManagedRequest> {
    await this.db
      .update(loanReview)
      .set(NOT_SETTLED)
      .where(eq(loanReview.requestId, id));
    return this.managedById(id);
  }

  /** The owner hears that their book is back and how, if they have an account. */
  private tellOwner(
    librarian: SessionUser,
    bookId: number,
    said: { condition: Condition | null; note: string | null },
  ) {
    const letters = this.db
      .select({
        title: books.title,
        author: books.author,
        name: user.name,
        email: user.email,
      })
      .from(books)
      .innerJoin(user, sql`${user.id} = ${ownerId}`)
      .where(eq(books.id, bookId))
      .then((owners) =>
        owners.map(({ name, email, ...book }) => ({
          to: email,
          email: bookBackToOwner({
            book,
            owner: { name, email },
            condition: said.condition,
            librarianNote: said.note,
            librarianName: librarian.name,
          }),
        })),
      );
    this.mailer.sendLater(letters);
  }

  /** Damage and loss count against a reader, so they hear of it. */
  private tellOfRemark(
    librarian: SessionUser,
    book: { title: string; author: string | null },
    reader: { name: string; email: string },
    { condition, note }: ReviewForm,
  ) {
    if (condition !== 'damaged' && condition !== 'lost') return;
    this.mailer.sendLater([
      {
        to: reader.email,
        email: returnRemark({
          book,
          reader,
          condition,
          librarianNote: note,
          librarianName: librarian.name,
        }),
      },
    ]);
  }

  async managedById(id: number): Promise<ManagedRequest> {
    const [row] = await selectManaged(this.db).where(eq(borrowRequest.id, id));
    if (!row) throw noSuchRequest();
    return toManagedRequest(row);
  }

  /** Readers always get their emails. Librarians can turn theirs off. */
  alertLibrarians(alert: 'newRequests' | 'loans', email: Email, who?: SQL) {
    this.mailer.sendLater(
      librariansWanting(this.db, alert, who).then((addresses) =>
        addresses.map((to) => ({ to, email })),
      ),
    );
  }
}

const NOT_SETTLED = {
  settledAs: null,
  settledNote: null,
  settledAt: null,
  settledBy: null,
};

async function saveReview(
  tx: Transaction,
  librarian: SessionUser,
  requestId: number,
  { condition, note }: ReviewForm,
  /** The condition is another than before, so how that was settled is moot. */
  changed: boolean,
) {
  const said = {
    condition,
    note,
    reviewedAt: new Date(),
    reviewedBy: librarian.id,
  };
  await tx
    .insert(loanReview)
    .values({ requestId, ...said })
    .onConflictDoUpdate({ target: loanReview.requestId, set: { ...said, ...(changed && NOT_SETTLED) },
    });
}

/** Keeps the day it was hidden, if it was already. */
const hide = (tx: Transaction, bookId: number) =>
  tx
    .update(books)
    .set({ hiddenAt: sql`coalesce(${books.hiddenAt}, now())` })
    .where(eq(books.id, bookId));
