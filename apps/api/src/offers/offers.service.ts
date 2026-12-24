import { ConflictException, Injectable } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import { librariansWanting } from '../alerts/who-wants.js';
import type { SessionUser } from '../common/access.js';
import type { BookOffer, ManagedOffer } from '../contract.js';
import type { Database } from '../database/client.js';
import { InjectDatabase } from '../database/database.module.js';
import { bookOffer } from '../database/schema.js';
import { Mailer } from '../mail/mailer.js';
import { bookOffered, offerDeclined } from '../mail/templates.js';
import type { DeclineForm } from '../requests/requests.schema.js';
import {
  isWaitingOffer,
  lockOffer,
  noSuchOffer,
  oldestFirst,
  selectManagedOffers,
  selectOffers,
  toManagedOffer,
  toOffer,
} from './offer-rows.js';
import type { OfferForm } from './offers.schema.js';

/** Enough for anyone, and few enough that nobody can flood the librarians. */
const MOST_WAITING = 10;
const PAGE_SIZE = 200;

/**
 * A reader offers to lend a book of their own. Any librarian can put it on the
 * shelf, through the usual book form (see BooksService.add), or decline it.
 * The reader can take it back until then.
 */
@Injectable()
export class OffersService {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly mailer: Mailer,
  ) {}

  /** A reader's offers, newest first. */
  async mine(readerId: string): Promise<BookOffer[]> {
    const rows = await selectOffers(this.db)
      .where(eq(bookOffer.readerId, readerId))
      .orderBy(desc(bookOffer.createdAt), desc(bookOffer.id));
    return rows.map(toOffer);
  }

  async offer(reader: SessionUser, form: OfferForm): Promise<BookOffer> {
    const waiting = await this.db
      .select({
        count: sql<number>`count(*)::int`,
        same: sql<boolean>`coalesce(bool_or(lower(${bookOffer.title}) = lower(${form.title}::text)), false)`,
      })
      .from(bookOffer)
      .where(and(eq(bookOffer.readerId, reader.id), isWaitingOffer));
    const { count = 0, same = false } = waiting[0] ?? {};
    if (same) {
      throw new ConflictException(
        'You have already offered this book. A librarian will answer soon.',
      );
    }
    if (count >= MOST_WAITING) {
      throw new ConflictException(
        `You have ${MOST_WAITING} offers waiting for an answer. Offer more once a librarian has answered them.`,
      );
    }

    const [row] = await this.db
      .insert(bookOffer)
      .values({
        readerId: reader.id,
        title: form.title,
        author: form.author,
        city: form.city,
        contact: form.contact,
        borrowDays: form.borrowDays,
        trustedOnly: form.trustedOnly,
        readerNote: form.note,
      })
      .returning({ id: bookOffer.id });
    const offer = await this.mineById(reader.id, row!.id);

    const email = bookOffered({ offer, reader });
    this.mailer.sendLater(
      librariansWanting(this.db, 'newRequests').then((addresses) =>
        addresses.map((to) => ({ to, email })),
      ),
    );
    return offer;
  }

  /** A reader can take an offer back until a librarian answers it. */
  async withdraw(readerId: string, id: number): Promise<void> {
    await this.db.transaction(async (tx) => {
      await lockOffer(tx, id, readerId);
      await tx.delete(bookOffer).where(eq(bookOffer.id, id));
    });
  }

  /** At the desk: offers waiting for an answer, longest wait first. */
  async waiting(): Promise<ManagedOffer[]> {
    const rows = await selectManagedOffers(this.db)
      .where(isWaitingOffer)
      .orderBy(...oldestFirst)
      .limit(PAGE_SIZE);
    return rows.map(toManagedOffer);
  }

  async managedById(id: number): Promise<ManagedOffer> {
    const [row] = await selectManagedOffers(this.db).where(
      eq(bookOffer.id, id),
    );
    if (!row) throw noSuchOffer();
    return toManagedOffer(row);
  }

  /** The book stays with the reader, and they hear why. */
  async decline(
    librarian: SessionUser,
    id: number,
    form: DeclineForm,
  ): Promise<ManagedOffer> {
    const offer = await this.db.transaction(async (tx) => {
      const offer = await lockOffer(tx, id);
      await tx
        .update(bookOffer)
        .set({
          status: 'declined',
          respondedAt: new Date(),
          respondedBy: librarian.id,
          librarianNote: form.note,
        })
        .where(eq(bookOffer.id, id));
      return offer;
    });

    this.mailer.sendLater([
      {
        to: offer.reader.email,
        email: offerDeclined({
          offer,
          reader: offer.reader,
          librarianNote: form.note,
          librarianName: librarian.name,
        }),
      },
    ]);
    return this.managedById(id);
  }

  private async mineById(readerId: string, id: number): Promise<BookOffer> {
    const [row] = await selectOffers(this.db).where(
      and(eq(bookOffer.id, id), eq(bookOffer.readerId, readerId)),
    );
    if (!row) throw noSuchOffer();
    return toOffer(row);
  }
}
