import { NotFoundException } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import type { BookStatus } from '../contract.js';
import type { Transaction } from '../database/client.js';
import { book, borrowRequest, location, user } from '../database/schema.js';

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
    })
    .from(book)
    .innerJoin(location, eq(location.id, book.locationId))
    .where(and(eq(book.id, bookId), isNull(book.removedAt)))
    .for('update', { of: book });
  if (!locked) throw new NotFoundException('That book is no longer listed');
  return locked;
}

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
