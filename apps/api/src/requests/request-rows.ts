import { eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isOverdue } from '../common/dates.js';
import type { ManagedRequest, MyRequest } from '../contract.js';
import type { Database } from '../database/client.js';
import {
  book,
  borrowRequest,
  location,
  profile,
  user,
} from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';

/*
 * How requests are read, for readers and for librarians. The profile, the desk
 * and the notification bell all show the same rows.
 */

const responder = alias(user, 'responder');
const readerCity = alias(location, 'reader_city');

/** 1 for whoever asked first. Null once the request has been answered. */
export const queuePosition = sql<number | null>`
  case when ${borrowRequest.status} = 'pending' then (
    select count(*)::int from ${borrowRequest} ahead
    where ahead.book_id = ${borrowRequest.bookId}
      and ahead.status = 'pending'
      and (ahead.created_at, ahead.id)
          <= (${borrowRequest.createdAt}, ${borrowRequest.id})
  ) end`;

const queueLength = sql<number | null>`
  case when ${borrowRequest.status} = 'pending' then (
    select count(*)::int from ${borrowRequest} queued
    where queued.book_id = ${borrowRequest.bookId}
      and queued.status = 'pending'
  ) end`;

const shared = {
  id: borrowRequest.id,
  status: borrowRequest.status,
  requestedDays: borrowRequest.requestedDays,
  readerNote: borrowRequest.readerNote,
  createdAt: borrowRequest.createdAt,
  respondedAt: borrowRequest.respondedAt,
  librarianNote: borrowRequest.librarianNote,
  dueAt: borrowRequest.dueAt,
  returnedAt: borrowRequest.returnedAt,
  position: queuePosition,
  bookId: book.id,
  title: book.title,
  author: book.author,
  coverKey: book.coverKey,
  ownerName: book.ownerName,
  ownerContact: book.ownerContact,
  cityName: location.name,
};

export const selectMine = (db: Database) =>
  db
    .select(shared)
    .from(borrowRequest)
    .innerJoin(book, eq(book.id, borrowRequest.bookId))
    .innerJoin(location, eq(location.id, book.locationId))
    .$dynamic();

export const selectManaged = (db: Database) =>
  db
    .select({
      ...shared,
      borrowDays: book.borrowDays,
      queueLength,
      readerId: user.id,
      readerName: user.name,
      readerEmail: user.email,
      readerTag: profile.tag,
      readerCityName: readerCity.name,
      respondedByName: responder.name,
    })
    .from(borrowRequest)
    .innerJoin(book, eq(book.id, borrowRequest.bookId))
    .innerJoin(location, eq(location.id, book.locationId))
    .innerJoin(user, eq(user.id, borrowRequest.readerId))
    .leftJoin(profile, eq(profile.userId, user.id))
    .leftJoin(readerCity, eq(readerCity.id, user.locationId))
    .leftJoin(responder, eq(responder.id, borrowRequest.respondedBy))
    .$dynamic();

export type MyRow = Awaited<ReturnType<typeof selectMine>>[number];
export type ManagedRow = Awaited<ReturnType<typeof selectManaged>>[number];

const iso = (date: Date | null) => date?.toISOString() ?? null;

function common(row: MyRow) {
  return {
    id: row.id,
    status: row.status,
    requestedDays: row.requestedDays,
    readerNote: row.readerNote,
    createdAt: row.createdAt.toISOString(),
    respondedAt: iso(row.respondedAt),
    librarianNote: row.librarianNote,
    dueAt: iso(row.dueAt),
    returnedAt: iso(row.returnedAt),
    overdue: isOverdue(row.dueAt, row.status),
    position: row.position,
  };
}

const bookOf = (row: MyRow) => ({
  id: row.bookId,
  title: row.title,
  author: row.author,
  coverUrl: pictureUrl(row.coverKey),
  ownerName: row.ownerName,
  cityName: row.cityName,
});

export const toMyRequest = (row: MyRow): MyRequest => ({
  ...common(row),
  book: bookOf(row),
  // An owner's phone number is for the person holding their book, no one else.
  ownerContact: row.status === 'lent' ? row.ownerContact : null,
});

export const toManagedRequest = (row: ManagedRow): ManagedRequest => ({
  ...common(row),
  book: {
    ...bookOf(row),
    ownerContact: row.ownerContact,
    borrowDays: row.borrowDays,
  },
  reader: {
    id: row.readerId,
    name: row.readerName,
    email: row.readerEmail,
    tag: row.readerTag,
    cityName: row.readerCityName,
  },
  respondedByName: row.respondedByName,
  queueLength: row.queueLength,
});
