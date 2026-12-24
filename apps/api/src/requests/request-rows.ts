import { eq, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { isOverdue } from '../common/dates.js';
import type {
  GivenBack,
  ManagedRequest,
  MoreTime,
  MyRequest,
  PastRequest,
} from '../contract.js';
import type { Database } from '../database/client.js';
import {
  book,
  bookWatch,
  borrowRequest,
  givenBack,
  loanExtension,
  loanReview,
  location,
  profile,
  user,
} from '../database/schema.js';
import { pictureUrl } from '../pictures/picture-storage.js';
import { toTrust, trustPoints } from '../trust/trust.js';
import {
  photoRows,
  reviewColumns,
  toManagedReview,
  toPhotos,
  toReview,
} from './review-rows.js';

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

/** The last time a reader asked for more time, for a query to join. */
export const moreTime = alias(loanExtension, 'more_time');
export const isLastAsked = sql`${moreTime.id} = (
  select max(asked.id) from ${loanExtension} asked
  where asked.request_id = ${borrowRequest.id}
)`;

/** The last time a reader said they gave the book back, for a query to join. */
export const saidBack = alias(givenBack, 'said_back');
export const isLastSaid = sql`${saidBack.id} = (
  select max(said.id) from ${givenBack} said
  where said.request_id = ${borrowRequest.id}
)`;

/** The reader says the book is back, and no librarian has answered yet. */
export const saysBack = sql`exists (
  select 1 from ${givenBack} said
  where said.request_id = ${borrowRequest.id} and said.status = 'pending'
)`;

/**
 * A request for a book, or for more time with one, or a book the reader says is
 * back, that has no answer yet.
 */
export const needsAnswer = sql`(
  ${borrowRequest.status} = 'pending'
  or exists (
    select 1 from ${loanExtension} asked
    where asked.request_id = ${borrowRequest.id} and asked.status = 'pending'
  )
  or ${saysBack}
)`;

/**
 * When they asked for whatever is unanswered. Needs `moreTime` and `saidBack`
 * joined.
 */
export const askedAt = sql<Date>`
  case when ${saidBack.status} = 'pending' then ${saidBack.createdAt}
  when ${moreTime.status} = 'pending' then ${moreTime.createdAt}
  else ${borrowRequest.createdAt} end`.mapWith(borrowRequest.createdAt);

/** Whoever has waited longest is at the top. */
export const longestWaitFirst = [
  sql`${askedAt} asc`,
  sql`${borrowRequest.id} asc`,
];

const firstDueAt = sql`(
  select given.previous_due_at from ${loanExtension} given
  where given.request_id = ${borrowRequest.id} and given.status = 'granted'
  order by given.id limit 1
)`.mapWith(borrowRequest.dueAt) as SQL<Date | null>;

/** The readers that claimWatchers will find when it comes back. */
const watchers = sql<number>`
  case when ${borrowRequest.status} = 'lent' then (
    select count(*)::int from ${bookWatch} watch
    inner join ${user} watcher on watcher.id = watch.reader_id
    where watch.book_id = ${book.id}
      and watch.told_at is null
      and watcher.location_id = ${book.locationId}
  ) else 0 end`;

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
  moreTime: {
    status: moreTime.status,
    until: moreTime.until,
    readerNote: moreTime.readerNote,
    askedAt: moreTime.createdAt,
    answeredAt: moreTime.respondedAt,
    librarianNote: moreTime.librarianNote,
  },
  givenBack: {
    status: saidBack.status,
    on: saidBack.backOn,
    saidAt: saidBack.createdAt,
    answeredAt: saidBack.respondedAt,
    librarianNote: saidBack.librarianNote,
  },
  review: reviewColumns,
  photos: photoRows,
};

export const selectMine = (db: Database) =>
  db
    .select({
      ...shared,
      listed: sql<boolean>`(
        ${book.removedAt} is null
        and ${book.hiddenAt} is null
        and ${book.locationId} is not distinct from ${user.locationId}
      )`,
    })
    .from(borrowRequest)
    .innerJoin(book, eq(book.id, borrowRequest.bookId))
    .innerJoin(location, eq(location.id, book.locationId))
    .innerJoin(user, eq(user.id, borrowRequest.readerId))
    .leftJoin(moreTime, isLastAsked)
    .leftJoin(saidBack, isLastSaid)
    .leftJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
    .$dynamic();

export const selectManaged = (db: Database) =>
  db
    .select({
      ...shared,
      borrowDays: book.borrowDays,
      hidden: sql<boolean>`${book.hiddenAt} is not null`,
      queueLength,
      readerId: user.id,
      readerName: user.name,
      readerEmail: user.email,
      readerTag: profile.tag,
      readerCityName: readerCity.name,
      readerPoints: trustPoints(user.id),
      respondedByName: responder.name,
      firstDueAt,
      watchers,
    })
    .from(borrowRequest)
    .innerJoin(book, eq(book.id, borrowRequest.bookId))
    .innerJoin(location, eq(location.id, book.locationId))
    .leftJoin(user, eq(user.id, borrowRequest.readerId))
    .leftJoin(profile, eq(profile.userId, user.id))
    .leftJoin(readerCity, eq(readerCity.id, user.locationId))
    .leftJoin(responder, eq(responder.id, borrowRequest.respondedBy))
    .leftJoin(moreTime, isLastAsked)
    .leftJoin(saidBack, isLastSaid)
    .leftJoin(loanReview, eq(loanReview.requestId, borrowRequest.id))
    .$dynamic();

type MyRow = Awaited<ReturnType<typeof selectMine>>[number];
type ManagedRow = Awaited<ReturnType<typeof selectManaged>>[number];
type SharedRow = Pick<MyRow, keyof typeof shared>;

const iso = (date: Date | null) => date?.toISOString() ?? null;

const toMoreTime = (asked: SharedRow['moreTime']): MoreTime | null =>
  asked && {
    ...asked,
    until: asked.until.toISOString(),
    askedAt: asked.askedAt.toISOString(),
    answeredAt: iso(asked.answeredAt),
  };

const toGivenBack = (said: SharedRow['givenBack']): GivenBack | null =>
  said && {
    ...said,
    saidAt: said.saidAt.toISOString(),
    answeredAt: iso(said.answeredAt),
  };

function common(row: SharedRow) {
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
    moreTime: toMoreTime(row.moreTime),
    givenBack: toGivenBack(row.givenBack),
    photos: toPhotos(row.photos),
  };
}

const bookOf = (row: SharedRow) => ({
  id: row.bookId,
  title: row.title,
  author: row.author,
  coverUrl: pictureUrl(row.coverKey),
  ownerName: row.ownerName,
  cityName: row.cityName,
});

export const toMyRequest = (row: MyRow): MyRequest => ({
  ...common(row),
  book: { ...bookOf(row), listed: row.listed },
  review: toReview(row.review),
  // An owner's phone number is for the person holding their book, no one else.
  ownerContact: row.status === 'lent' ? row.ownerContact : null,
});

const readerOf = (row: ManagedRow): PastRequest['reader'] =>
  row.readerId !== null && row.readerName !== null && row.readerEmail !== null
    ? {
        id: row.readerId,
        name: row.readerName,
        email: row.readerEmail,
        tag: row.readerTag,
        cityName: row.readerCityName,
        trust: toTrust(row.readerPoints),
      }
    : null;

export const toPastRequest = (row: ManagedRow): PastRequest => ({
  ...common(row),
  book: {
    ...bookOf(row),
    ownerContact: row.ownerContact,
    borrowDays: row.borrowDays,
    hidden: row.hidden,
  },
  reader: readerOf(row),
  review: toManagedReview(row.review),
  respondedByName: row.respondedByName,
  queueLength: row.queueLength,
  firstDueAt: iso(row.firstDueAt),
  watchers: row.watchers,
});

/** Nobody can be removed while a request of theirs is open, so it has a reader. */
export const toManagedRequest = (row: ManagedRow): ManagedRequest => ({
  ...toPastRequest(row),
  reader: readerOf(row)!,
});
