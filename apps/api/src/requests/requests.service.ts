import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, notInArray, type SQL, sql } from 'drizzle-orm';
import { librariansWanting } from '../alerts/who-wants.js';
import type { SessionUser } from '../common/access.js';
import { addDays, clubClock, endOfClubDay } from '../common/dates.js';
import type {
  ManagedRequest,
  MyRequest,
  Page,
  RequestCounts,
} from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { borrowRequest, user } from '../database/schema.js';
import { Mailer } from '../mail/mailer.js';
import {
  type Email,
  loanConfirmed,
  newRequest,
  requestAccepted,
  requestDeclined,
  requestPassedOver,
} from '../mail/templates.js';
import { closePending, lockBook, refreshStatus } from './book-queue.js';
import {
  selectManaged,
  selectMine,
  toManagedRequest,
  toMyRequest,
} from './request-rows.js';
import type {
  AcceptForm,
  DeclineForm,
  ManageQuery,
  RequestForm,
} from './requests.schema.js';

const LONGEST_LOAN_DAYS = 365;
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
        if (locked.locationId !== reader.locationId) {
          throw new NotFoundException(
            'That book is not on the shelves in your city',
          );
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

        // A second reader can still get here if both had the page open while
        // the book was available. They join the queue behind the first.
        const days = form.days ?? locked.borrowDays;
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
      const found = await this.find(tx, id);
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

  private async mineById(readerId: string, id: number): Promise<MyRequest> {
    const [row] = await selectMine(this.db).where(
      and(eq(borrowRequest.id, id), eq(borrowRequest.readerId, readerId)),
    );
    if (!row) throw noSuchRequest();
    return toMyRequest(row);
  }

  /* ----------------------------- librarians ---------------------------- */

  async managed({ view, page }: ManageQuery): Promise<Page<ManagedRequest>> {
    const { where, order } = {
      // Whoever asked first is at the top.
      pending: {
        where: eq(borrowRequest.status, 'pending'),
        order: [asc(borrowRequest.createdAt), asc(borrowRequest.id)],
      },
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
    return { items: rows.map(toManagedRequest), total };
  }

  async counts(): Promise<RequestCounts> {
    const is = (condition: ReturnType<typeof sql>) =>
      sql<number>`count(*) filter (where ${condition})::int`;
    const [counts] = await this.db
      .select({
        pending: is(sql`${borrowRequest.status} = 'pending'`),
        lent: is(sql`${borrowRequest.status} = 'lent'`),
        overdue: is(
          sql`${borrowRequest.status} = 'lent' and ${borrowRequest.dueAt} < now()`,
        ),
      })
      .from(borrowRequest);
    return counts ?? { pending: 0, lent: 0, overdue: 0 };
  }

  /**
   * Lends the book to whoever asked first. Everyone else in the queue is told
   * that an earlier reader got it.
   */
  async accept(
    librarian: SessionUser,
    id: number,
    form: AcceptForm,
  ): Promise<ManagedRequest> {
    const today = clubClock(new Date()).day;
    if (form.dueOn < today) {
      throw new BadRequestException('Choose a return date from today onwards');
    }
    if (form.dueOn > addDays(today, LONGEST_LOAN_DAYS)) {
      throw new BadRequestException('Choose a return date within a year');
    }
    const dueAt = endOfClubDay(form.dueOn);

    const { book, reader, passedOver } = await this.db.transaction(
      async (tx) => {
        const found = await this.find(tx, id);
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
        const current = await this.find(tx, id);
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
      const found = await this.find(tx, id);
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

  async markReturned(id: number): Promise<ManagedRequest> {
    await this.db.transaction(async (tx) => {
      const found = await this.find(tx, id);
      if (!found) throw noSuchRequest();
      await lockBook(tx, found.bookId);
      const returned = await tx
        .update(borrowRequest)
        .set({ status: 'returned', returnedAt: new Date() })
        .where(and(eq(borrowRequest.id, id), eq(borrowRequest.status, 'lent')))
        .returning({ id: borrowRequest.id });
      if (returned.length === 0) {
        throw new ConflictException('This book is not out on loan');
      }
      await refreshStatus(tx, found.bookId);
    });
    return this.managedById(id);
  }

  private async managedById(id: number): Promise<ManagedRequest> {
    const [row] = await selectManaged(this.db).where(eq(borrowRequest.id, id));
    if (!row) throw noSuchRequest();
    return toManagedRequest(row);
  }

  private async find(tx: Transaction, id: number) {
    const [found] = await tx
      .select({
        bookId: borrowRequest.bookId,
        readerId: borrowRequest.readerId,
        status: borrowRequest.status,
        reader: { name: user.name, email: user.email },
      })
      .from(borrowRequest)
      .innerJoin(user, eq(user.id, borrowRequest.readerId))
      .where(eq(borrowRequest.id, id));
    return found;
  }

  /** Readers always get their emails. Librarians can turn theirs off. */
  private alertLibrarians(
    alert: 'newRequests' | 'loans',
    email: Email,
    who?: SQL,
  ) {
    this.mailer.sendLater(
      librariansWanting(this.db, alert, who).then((addresses) =>
        addresses.map((to) => ({ to, email })),
      ),
    );
  }
}

const noSuchRequest = () => new NotFoundException('That request does not exist');
const alreadyAnswered = () =>
  new ConflictException('That request has already been answered');
