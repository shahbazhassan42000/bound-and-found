import { ConflictException, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { SessionUser } from '../common/access.js';
import type { ManagedRequest, MyRequest } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { givenBack, loanExtension } from '../database/schema.js';
import { Mailer } from '../mail/mailer.js';
import { givenBackNotYet, givenBackSaid } from '../mail/templates.js';
import { alreadyAnswered, lockLoan } from './book-queue.js';
import { returnDay } from './loan-dates.js';
import type { DeclineForm, GivenBackForm } from './requests.schema.js';
import { RequestsService } from './requests.service.js';

/**
 * A reader says they gave a book back. It stays on loan until a librarian
 * checks: marking it returned puts it on the shelf, and "not back yet" tells
 * the reader so.
 */
@Injectable()
export class GivenBackService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly mailer: Mailer,
    private readonly requests: RequestsService,
  ) {}

  async say(
    reader: SessionUser,
    id: number,
    form: GivenBackForm,
  ): Promise<MyRequest> {
    const { book, dueAt, on } = await this.db.transaction(async (tx) => {
      const loan = await lockLoan(tx, id, reader.id);
      const on = returnDay(form.returnedOn, loan.lentAt);
      const said = await tx
        .insert(givenBack)
        .values({ requestId: id, backOn: on })
        .onConflictDoNothing()
        .returning({ id: givenBack.id });
      if (said.length === 0) {
        throw new ConflictException(
          'You have already said you gave this book back',
        );
      }
      // With the book back, they no longer need the time they were asking for.
      await tx
        .delete(loanExtension)
        .where(
          and(
            eq(loanExtension.requestId, id),
            eq(loanExtension.status, 'pending'),
          ),
        );
      return { ...loan, on };
    });

    this.requests.alertLibrarians(
      'newRequests',
      givenBackSaid({ book, reader, dueAt, on }),
    );
    return this.requests.mineById(reader.id, id);
  }

  /** A reader can take it back until a librarian answers. */
  async cancel(readerId: string, id: number): Promise<MyRequest> {
    await this.db.transaction(async (tx) => {
      await lockLoan(tx, id, readerId);
      const cancelled = await tx
        .delete(givenBack)
        .where(isWaiting(id))
        .returning({ id: givenBack.id });
      if (cancelled.length === 0) throw alreadyAnswered();
    });
    return this.requests.mineById(readerId, id);
  }

  /** The owner does not have it. The loan goes on, and the reader hears why. */
  async decline(
    librarian: SessionUser,
    id: number,
    form: DeclineForm,
  ): Promise<ManagedRequest> {
    const { book, reader, dueAt, on } = await this.db.transaction(
      async (tx) => {
        const loan = await lockLoan(tx, id);
        const [answered] = await tx
          .update(givenBack)
          .set({
            status: 'declined',
            respondedAt: new Date(),
            respondedBy: librarian.id,
            librarianNote: form.note,
          })
          .where(isWaiting(id))
          .returning({ on: givenBack.backOn });
        if (!answered) throw alreadyAnswered();
        return { ...loan, on: answered.on };
      },
    );

    this.mailer.sendLater([
      {
        to: reader.email,
        email: givenBackNotYet({
          book,
          reader,
          dueAt,
          on,
          librarianNote: form.note,
          librarianName: librarian.name,
        }),
      },
    ]);
    return this.requests.managedById(id);
  }
}

/** What this loan's reader has said and nobody has answered. One at most. */
export const isWaiting = (requestId: number) =>
  and(eq(givenBack.requestId, requestId), eq(givenBack.status, 'pending'));
