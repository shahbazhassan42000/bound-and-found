import Link from 'next/link';
import type { ManagedBook } from '@contract';
import { STATUS } from '@/lib/book-status';
import { fullDate } from '@/lib/dates';
import { OverdueLabel } from './date-slip';

/** Where a book is, for librarians. */
export function BookStanding({ book }: { book: ManagedBook }) {
  const { loan, status, waiting, hidden } = book;
  return (
    <p className={status === 'available' && !hidden ? 'text-burgundy' : ''}>
      {hidden && (
        <>
          <span className="label-note">Hidden</span>{' '}
        </>
      )}
      {loan ? (
        <>
          {loan.overdue && (
            <>
              <OverdueLabel />{' '}
            </>
          )}
          With{' '}
          <Link href={`/manage/members/${loan.reader.id}`} className="link">
            <bdi>{loan.reader.name}</bdi>
          </Link>{' '}
          until {fullDate(loan.dueAt)}
        </>
      ) : hidden && status === 'available' ? (
        'Readers cannot see it'
      ) : (
        STATUS[status]
      )}
      {waiting > 1 && `, ${waiting} readers in line`}
    </p>
  );
}
