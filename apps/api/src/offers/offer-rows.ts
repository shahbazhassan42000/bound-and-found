import { ConflictException, NotFoundException } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { BookOffer, ManagedOffer } from '../contract.js';
import type { Database, Transaction } from '../database/client.js';
import {
  book,
  bookOffer,
  location,
  profile,
  user,
} from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';
import { toTrust, trustPoints } from '../trust/trust.js';

/*
 * How offers are read. The reader's page, the desk and the bell all show the
 * same rows.
 */

const answerer = alias(user, 'answerer');
const readerCity = alias(location, 'reader_city');

/** Offers nobody has answered. */
export const isWaitingOffer = eq(bookOffer.status, 'pending');
export const oldestFirst = [asc(bookOffer.createdAt), asc(bookOffer.id)];

const columns = {
  id: bookOffer.id,
  status: bookOffer.status,
  title: bookOffer.title,
  author: bookOffer.author,
  city: bookOffer.city,
  contact: bookOffer.contact,
  borrowDays: bookOffer.borrowDays,
  trustedOnly: bookOffer.trustedOnly,
  readerNote: bookOffer.readerNote,
  createdAt: bookOffer.createdAt,
  respondedAt: bookOffer.respondedAt,
  librarianNote: bookOffer.librarianNote,
  bookId: book.id,
  coverKey: book.coverKey,
  removedAt: book.removedAt,
};

export const selectOffers = (db: Database) =>
  db
    .select(columns)
    .from(bookOffer)
    .leftJoin(book, eq(book.id, bookOffer.bookId))
    .$dynamic();

export const selectManagedOffers = (db: Database) =>
  db
    .select({
      ...columns,
      readerId: user.id,
      readerName: user.name,
      readerEmail: user.email,
      readerTag: profile.tag,
      readerCityName: readerCity.name,
      readerPoints: trustPoints(user.id),
      answeredByName: answerer.name,
    })
    .from(bookOffer)
    .innerJoin(user, eq(user.id, bookOffer.readerId))
    .leftJoin(profile, eq(profile.userId, user.id))
    .leftJoin(readerCity, eq(readerCity.id, user.locationId))
    .leftJoin(answerer, eq(answerer.id, bookOffer.respondedBy))
    .leftJoin(book, eq(book.id, bookOffer.bookId))
    .$dynamic();

type OfferRow = Awaited<ReturnType<typeof selectOffers>>[number];
type ManagedOfferRow = Awaited<ReturnType<typeof selectManagedOffers>>[number];

export const toOffer = (row: OfferRow): BookOffer => ({
  id: row.id,
  status: row.status,
  title: row.title,
  author: row.author,
  city: row.city,
  contact: row.contact,
  borrowDays: row.borrowDays,
  trustedOnly: row.trustedOnly,
  readerNote: row.readerNote,
  offeredAt: row.createdAt.toISOString(),
  answeredAt: row.respondedAt?.toISOString() ?? null,
  librarianNote: row.librarianNote,
  book:
    row.bookId === null
      ? null
      : {
          id: row.bookId,
          coverUrl: pictureUrl(row.coverKey),
          removed: row.removedAt !== null,
        },
});

export const toManagedOffer = (row: ManagedOfferRow): ManagedOffer => ({
  ...toOffer(row),
  reader: {
    id: row.readerId,
    name: row.readerName,
    email: row.readerEmail,
    tag: row.readerTag,
    cityName: row.readerCityName,
    trust: toTrust(row.readerPoints),
  },
  answeredByName: row.answeredByName,
});

/**
 * An offer that is still waiting, which nobody else can answer until this is
 * done. Of two librarians answering it at once, the second is told it has been
 * answered. With a reader, it has to be theirs.
 */
export async function lockOffer(
  tx: Transaction,
  id: number,
  readerId?: string,
) {
  const [offer] = await tx
    .select({
      id: bookOffer.id,
      readerId: bookOffer.readerId,
      status: bookOffer.status,
      title: bookOffer.title,
      author: bookOffer.author,
      reader: { name: user.name, email: user.email },
    })
    .from(bookOffer)
    .innerJoin(user, eq(user.id, bookOffer.readerId))
    .where(eq(bookOffer.id, id))
    .for('update', { of: bookOffer });
  if (!offer || (readerId && offer.readerId !== readerId)) {
    throw noSuchOffer();
  }
  if (offer.status !== 'pending') throw offerAnswered();
  return offer;
}

export const noSuchOffer = () =>
  new NotFoundException(
    'That offer does not exist. It may have been taken back.',
  );
export const offerAnswered = () =>
  new ConflictException('That offer has already been answered');
