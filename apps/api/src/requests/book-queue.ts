import { ConflictException, NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { BookStatus } from '../contract.js';
import type { Transaction } from '../database/client.js';
import {
  book,
  bookWatch,
  borrowRequest,
  givenBack,
  location,
  user,
} from '../database/schema.js';

/**
 * Everything that changes who has a book, or who is waiting for it, takes this
 * lock first. Two people acting on one book at the same moment then happen one
 * after the other, and the second sees what the first did.
 */
export async function lockBook(tx: Transaction, bookId: number) {
  const [locked] = await tx
    .select({
      id: book.id,
      title: book.title,
      author: book.author,
      ownerName: book.ownerName,
      ownerContact: book.ownerContact,
      status: book.status,
      borrowDays: book.borrowDays,
      locationId: book.locationId,
      cityName: location.name,
      hiddenAt: book.hiddenAt,
    })
    .from(book)
    .innerJoin(location, eq(location.id, book.locationId))
    .where(and(eq(book.id, bookId), isNull(book.removedAt)))
    .for('update', { of: book });
  if (!locked) throw new NotFoundException('That book is no longer listed');
  return locked;
}

export async function findRequest(tx: Transaction, id: number) {
  const [found] = await tx
    .select({
      bookId: borrowRequest.bookId,
      readerId: user.id,
      status: borrowRequest.status,
      lentAt: borrowRequest.respondedAt,
      dueAt: borrowRequest.dueAt,
      reader: { name: user.name, email: user.email },
    })
    .from(borrowRequest)
    .innerJoin(user, eq(user.id, borrowRequest.readerId))
    .where(eq(borrowRequest.id, id));
  return found;
}

/**
 * A loan as it stands, which nobody else can change until this is done. With a
 * reader, it has to be theirs.
 */
export async function lockLoan(tx: Transaction, id: number, readerId?: string) {
  const found = await findRequest(tx, id);
  if (!found || (readerId && found.readerId !== readerId)) {
    throw noSuchRequest();
  }
  const book = await lockBook(tx, found.bookId);
  const loan = await findRequest(tx, id);
  if (loan?.status !== 'lent' || !loan.dueAt) {
    throw new ConflictException('This book is not out on loan');
  }
  return { book, reader: loan.reader, dueAt: loan.dueAt, lentAt: loan.lentAt };
}

/** Whether the reader says it is back, and is waiting for a librarian. */
export async function saysItIsBack(
  tx: Transaction,
  requestId: number,
): Promise<boolean> {
  const [said] = await tx
    .select({ id: givenBack.id })
    .from(givenBack)
    .where(
      and(eq(givenBack.requestId, requestId), eq(givenBack.status, 'pending')),
    );
  return said !== undefined;
}

/** What a reader hears of a book that is elsewhere, or hidden. */
export const notOnTheirShelves = () =>
  new NotFoundException('That book is not on the shelves in your city');
export const noSuchRequest = () =>
  new NotFoundException('That request does not exist');
export const alreadyAnswered = () =>
  new ConflictException('That request has already been answered');

/** Closes requests still waiting, and says whose they were. */
export async function closePending(
  tx: Transaction,
  bookId: number,
  answer: {
    status: 'passed_over' | 'declined';
    respondedBy: string;
    librarianNote?: string;
  },
) {
  const closed = await tx
    .update(borrowRequest)
    .set({ ...answer, respondedAt: new Date() })
    .from(user)
    .where(
      and(
        eq(borrowRequest.bookId, bookId),
        eq(borrowRequest.status, 'pending'),
        eq(user.id, borrowRequest.readerId),
      ),
    )
    .returning({ name: user.name, email: user.email });
  return closed;
}

/**
 * The readers who asked to hear when this book is back, each marked as told.
 * Someone who has moved to another city could not borrow it, so they are not.
 */
export async function claimWatchers(
  tx: Transaction,
  { id, locationId }: { id: number; locationId: number },
) {
  return tx
    .update(bookWatch)
    .set({ toldAt: new Date() })
    .from(user)
    .where(
      and(
        eq(bookWatch.bookId, id),
        isNull(bookWatch.toldAt),
        eq(user.id, bookWatch.readerId),
        eq(user.locationId, locationId),
      ),
    )
    .returning({ name: user.name, email: user.email });
}

/** Works out the book's status from its requests and stores it. */
export async function refreshStatus(tx: Transaction, bookId: number) {
  const open = await tx
    .selectDistinct({ status: borrowRequest.status })
    .from(borrowRequest)
    .where(eq(borrowRequest.bookId, bookId));
  const has = (status: string) => open.some((row) => row.status === status);
  const status: BookStatus = has('lent')
    ? 'lent'
    : has('pending')
      ? 'requested'
      : 'available';
  await tx.update(book).set({ status }).where(eq(book.id, bookId));
}
