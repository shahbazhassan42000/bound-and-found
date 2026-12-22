import Link from 'next/link';
import type { Loan } from '@contract';
import { days, daysLeft, stampDate, timeLeft } from '@/lib/dates';
import { Cover } from './cover';

interface Props {
  loans: Loan[];
  /** Whose history it is, so that they are not named on every line. */
  of: 'book' | 'reader';
}

/** Each time a book went out, and how it came back. */
export const LoanHistory = ({ loans, of }: Props) => (
  <ul className="divide-y divide-mist border-y border-mist">
    {loans.map((loan) => (
      <li
        key={loan.requestId}
        className="flex flex-wrap items-start justify-between gap-x-8 gap-y-2 py-4 text-[17px]"
      >
        <div className="flex min-w-[200px] flex-1 items-start gap-4">
          {of === 'reader' && <Cover book={loan.book} className="w-[44px]" />}
          <div>
            {of === 'reader' ? (
              <Link href={`/manage/books/${loan.book.id}`} className="link">
                <bdi>{loan.book.title}</bdi>
              </Link>
            ) : loan.reader ? (
              <Link href={`/manage/members/${loan.reader.id}`} className="link">
                <bdi>{loan.reader.name}</bdi>
              </Link>
            ) : (
              'A former member'
            )}
            {loan.lentByName && (
              <p className="text-[15px] text-slate">
                Lent by <bdi>{loan.lentByName}</bdi>
              </p>
            )}
          </div>
        </div>
        <div className="sm:text-right">
          <p className="font-hand text-[18px]">
            {loan.returnedAt
              ? `${stampDate(loan.lentAt)} to ${stampDate(loan.returnedAt)}`
              : `Out since ${stampDate(loan.lentAt)}`}
          </p>
          <How loan={loan} />
        </div>
      </li>
    ))}
  </ul>
);

function How({ loan: { returnedAt, dueAt, daysLate } }: { loan: Loan }) {
  if (daysLate > 0) {
    return (
      <p className="mt-1">
        <span className="label-late">
          {days(daysLate)} late{!returnedAt && ' so far'}
        </span>
      </p>
    );
  }
  return (
    <p className="text-[15px] text-slate">
      {returnedAt
        ? 'Returned on time'
        : daysLeft(dueAt) === 0
          ? 'Due today'
          : `Due ${stampDate(dueAt)}, ${timeLeft(dueAt)}`}
    </p>
  );
}
