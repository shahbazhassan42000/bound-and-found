import { ConflictException, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { SessionUser } from '../common/access.js';
import type { ManagedRequest, MyRequest } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { borrowRequest, loanExtension } from '../database/schema.js';
import { Mailer } from '../mail/mailer.js';
import {
  moreTimeAsked,
  moreTimeDeclined,
  moreTimeGiven,
} from '../mail/templates.js';
import {
  alreadyAnswered,
  findRequest,
  lockBook,
  noSuchRequest,
} from './book-queue.js';
import { dueDate } from './loan-dates.js';
import type { DeclineForm, DueDateForm } from './requests.schema.js';
import { RequestsService } from './requests.service.js';

/** Keeping a book past its date: a reader asks, and a librarian answers. */
@Injectable()
export class MoreTimeService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly mailer: Mailer,
    private readonly requests: RequestsService,
  ) {}

  async ask(
    reader: SessionUser,
    id: number,
    form: DueDateForm,
  ): Promise<MyRequest> {
    const { book, dueAt, until } = await this.db.transaction(async (tx) => {
      const loan = await this.lockLoan(tx, id, reader.id);
      const wanted = dueDate(form.dueOn, loan.dueAt);
      const asked = await tx
        .insert(loanExtension)
        .values({ requestId: id, until: wanted, readerNote: form.note })
        .onConflictDoNothing()
        .returning({ id: loanExtension.id });
      if (asked.length === 0) {
        throw new ConflictException(
          'You have already asked for more time with this book',
        );
      }
      return { ...loan, until: wanted };
    });

    this.requests.alertLibrarians(
      'newRequests',
      moreTimeAsked({ book, reader, dueAt, until, readerNote: form.note }),
    );
    return this.requests.mineById(reader.id, id);
  }

  /** A reader can change their mind until a librarian answers. */
  async cancel(readerId: string, id: number): Promise<MyRequest> {
    await this.db.transaction(async (tx) => {
      await this.lockLoan(tx, id, readerId);
      const cancelled = await tx
        .delete(loanExtension)
        .where(isWaiting(id))
        .returning({ id: loanExtension.id });
      if (cancelled.length === 0) throw alreadyAnswered();
    });
    return this.requests.mineById(readerId, id);
  }

  /** The librarian sets the date. It need not be the one that was asked for. */
  async give(
    librarian: SessionUser,
    id: number,
    form: DueDateForm,
  ): Promise<ManagedRequest> {
    const { book, reader, dueAt } = await this.db.transaction(async (tx) => {
      const loan = await this.lockLoan(tx, id);
      const newDate = dueDate(form.dueOn, loan.dueAt);
      await this.answer(tx, id, {
        status: 'granted',
        respondedBy: librarian.id,
        librarianNote: form.note,
        previousDueAt: loan.dueAt,
      });
      await tx
        .update(borrowRequest)
        .set({ dueAt: newDate })
        .where(eq(borrowRequest.id, id));
      return { ...loan, dueAt: newDate };
    });

    this.mailer.sendLater([
      {
        to: reader.email,
        email: moreTimeGiven({
          book,
          reader,
          dueAt,
          librarianNote: form.note,
          librarianName: librarian.name,
        }),
      },
    ]);
    return this.requests.managedById(id);
  }

  async decline(
    librarian: SessionUser,
    id: number,
    form: DeclineForm,
  ): Promise<ManagedRequest> {
    const { book, reader, dueAt } = await this.db.transaction(async (tx) => {
      const loan = await this.lockLoan(tx, id);
      await this.answer(tx, id, {
        status: 'declined',
        respondedBy: librarian.id,
        librarianNote: form.note,
      });
      return loan;
    });

    this.mailer.sendLater([
      {
        to: reader.email,
        email: moreTimeDeclined({
          book,
          reader,
          dueAt,
          librarianNote: form.note,
          librarianName: librarian.name,
        }),
      },
    ]);
    return this.requests.managedById(id);
  }

  /** A loan as it stands, which nobody else can change until this is done. */
  private async lockLoan(tx: Transaction, id: number, readerId?: string) {
    const found = await findRequest(tx, id);
    if (!found || (readerId && found.readerId !== readerId)) {
      throw noSuchRequest();
    }
    const book = await lockBook(tx, found.bookId);
    const loan = await findRequest(tx, id);
    if (loan?.status !== 'lent' || !loan.dueAt) {
      throw new ConflictException('This book is not out on loan');
    }
    return { book, reader: loan.reader, dueAt: loan.dueAt };
  }

  private async answer(
    tx: Transaction,
    id: number,
    answer: {
      status: 'granted' | 'declined';
      respondedBy: string;
      librarianNote: string | null;
      previousDueAt?: Date;
    },
  ) {
    const answered = await tx
      .update(loanExtension)
      .set({ ...answer, respondedAt: new Date() })
      .where(isWaiting(id))
      .returning({ id: loanExtension.id });
    if (answered.length === 0) throw alreadyAnswered();
  }
}

/** The question that this loan has open. There is one at most. */
const isWaiting = (requestId: number) =>
  and(
    eq(loanExtension.requestId, requestId),
    eq(loanExtension.status, 'pending'),
  );
