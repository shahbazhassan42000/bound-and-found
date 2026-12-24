import Link from 'next/link';
import type { Loan } from '@contract';
import { days, daysLeft, stampDate, timeLeft } from '@/lib/dates';
import { CAME_BACK, PUT_RIGHT } from '@/lib/trust';
import { Cover } from './cover';
import { LoanPhotos } from './loan-photos';
import { ReviewLoan } from './review-loan';
import { SettleLoan } from './settle-loan';

interface Props {
  loans: Loan[];
  /** Whose history it is, so that they are not named on every line. */
  of: 'book' | 'reader' | 'all';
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
          {of !== 'book' && <Cover book={loan.book} className="w-[44px]" />}
          <div>
            {of !== 'book' && (
              <p>
                <Link href={`/manage/books/${loan.book.id}`} className="link">
                  <bdi>{loan.book.title}</bdi>
                </Link>
              </p>
            )}
            {of !== 'reader' && (
              <p>
                {loan.reader ? (
                  <Link
                    href={`/manage/members/${loan.reader.id}`}
                    className="link"
                  >
                    <bdi>{loan.reader.name}</bdi>
                  </Link>
                ) : (
                  'A former member'
                )}
              </p>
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
          <Remarks loan={loan} />
          {loan.returnedAt && loan.reader && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 sm:justify-end">
              <ReviewLoan loan={loan} />
              {(loan.review?.condition === 'damaged' ||
                loan.review?.condition === 'lost') && (
                <SettleLoan loan={loan} />
              )}
            </div>
          )}
        </div>
        <LoanPhotos
          loanId={loan.requestId}
          photos={loan.photos}
          add={loan.reader ? (loan.returnedAt ? 'back' : 'lent') : undefined}
          atDesk
          className="basis-full"
        />
      </li>
    ))}
  </ul>
);

function Remarks({ loan: { review } }: { loan: Loan }) {
  if (!review) return null;
  const { condition, note, settled, owner } = review;
  return (
    <>
      {condition === 'damaged' ? (
        <p className="mt-1">
          <span className="label-late">Damaged</span>
        </p>
      ) : (
        condition !== 'lost' && (
          <p className="text-[15px] text-slate">
            Came back: {CAME_BACK[condition]}
          </p>
        )
      )}
      {note && (
        <p dir="auto" className="max-w-[340px] font-hand text-[18px]">
          “{note}”
        </p>
      )}
      {settled && (
        <p className="max-w-[340px] text-[15px] text-slate">
          Put right on {stampDate(settled.at)}: {PUT_RIGHT[settled.as]}
          {settled.note && (
            <>
              . “<bdi>{settled.note}</bdi>”
            </>
          )}
        </p>
      )}
      {owner?.agrees && (
        <p className="text-[15px] text-slate">The owner says this is right</p>
      )}
      {owner && !owner.agrees && (
        <div className="mt-1 max-w-[340px]">
          <span className="label-late">The owner disagrees</span>
          {owner.note && (
            <p dir="auto" className="font-hand text-[18px]">
              “{owner.note}”
            </p>
          )}
        </div>
      )}
    </>
  );
}

function How({
  loan: { returnedAt, dueAt, daysLate, review },
}: {
  loan: Loan;
}) {
  if (review?.condition === 'lost') {
    return (
      <p className="mt-1">
        <span className="label-late">Lost</span>
      </p>
    );
  }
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
