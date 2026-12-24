import type { Metadata } from 'next';
import Link from 'next/link';
import type { BookPage } from '@contract';
import { BookSpread } from '@/components/book-spread';
import { ConfirmButton } from '@/components/confirm-button';
import { WatchButton } from '@/components/watch-button';
import { STATUS } from '@/lib/book-status';
import { days, stampDate } from '@/lib/dates';
import { read, requireSignedIn } from '@/lib/server-api';
import { CountOpening } from './count-opening';
import { RequestForm } from './request-form';

export const metadata: Metadata = { title: 'Borrow a book' };

export default async function OneBookPage({
  params,
}: PageProps<'/books/[id]'>) {
  await requireSignedIn();
  const { id } = await params;
  const book = await read<BookPage>(`/api/books/${encodeURIComponent(id)}`);

  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-10 pb-28">
      <Link href="/books" className="link text-[17px]">
        Back to the shelves
      </Link>
      <BookSpread
        book={book}
        facts={{
          Owner: <bdi>{book.ownerName}</bdi>,
          City: <bdi>{book.city.name}</bdi>,
          'Usual loan': days(book.borrowDays),
          'Lent to': book.trustedOnly ? 'Trusted readers only' : null,
        }}
      >
        <div className="mt-10">
          {book.yours ? <Yours book={book} /> : <Borrowing book={book} />}
        </div>
        <OtherCopies book={book} />
        <LentBefore book={book} />
      </BookSpread>
      {!book.yours && <CountOpening bookId={book.id} />}
    </div>
  );
}

/** The same book from other owners in the city, each with its own page. */
function OtherCopies({ book: { otherCopies } }: { book: BookPage }) {
  if (otherCopies.length === 0) return null;
  return (
    <section className="mt-14 border-t border-mist pt-8 text-[17px]">
      <h2 className="text-[24px]">Other copies</h2>
      <ul className="mt-3 divide-y divide-mist">
        {otherCopies.map(({ id, ownerName, status }) => (
          <li
            key={id}
            className="flex flex-wrap justify-between gap-x-6 gap-y-1 py-3"
          >
            <Link href={`/books/${id}`} className="link">
              From <bdi>{ownerName}</bdi>
            </Link>
            <span
              className={status === 'available' ? 'text-burgundy' : 'text-slate'}
            >
              {STATUS[status]}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The slip from inside the cover, with a line for each time it went out. */
function LentBefore({ book: { timesLent, outings } }: { book: BookPage }) {
  const older = timesLent - outings.length;
  return (
    <section className="mt-14 border-t border-mist pt-8 text-[17px]">
      <h2 className="text-[24px]">Who had it before</h2>
      {timesLent === 0 ? (
        <p className="mt-2 text-slate">Nobody yet. You could be the first.</p>
      ) : (
        <div className="slip mt-5">
          <p className="slip-title">
            {timesLent === 1 ? 'Lent once' : `Lent ${timesLent} times`}
          </p>
          <ol className="slip-lines text-[19px]">
            {outings.map(({ lentAt, returnedAt }) => (
              <li key={lentAt}>
                {returnedAt
                  ? `${stampDate(lentAt)} to ${stampDate(returnedAt)}`
                  : `Out since ${stampDate(lentAt)}`}
              </li>
            ))}
            {older > 0 && <li>and {older} before that</li>}
          </ol>
        </div>
      )}
    </section>
  );
}

/** They offered it to the club, so it is not for them to borrow. */
function Yours({ book }: { book: BookPage }) {
  return (
    <p className="card text-[17px]">
      This is your book. Thank you for lending it. Readers in{' '}
      <bdi>{book.city.name}</bdi> can ask to borrow it, and whoever borrows it
      brings it back to you.
    </p>
  );
}

function Borrowing({ book }: { book: BookPage }) {
  if (book.myRequest?.status === 'pending') {
    return (
      <div className="panel">
        <p>
          You have asked for this book. A librarian will answer soon, and we
          will email you when they do.
        </p>
        <ConfirmButton
          label="Cancel my request"
          className="mt-4 text-[17px] underline underline-offset-[3px]"
          question="Cancel your request?"
          yes="Cancel my request"
          no="Keep it"
          method="POST"
          path={`/api/requests/${book.myRequest.id}/cancel`}
        >
          If someone else asks for it, they will be ahead of you.
        </ConfirmButton>
      </div>
    );
  }
  if (book.myRequest?.status === 'lent') {
    return (
      <p className="card text-[17px]">
        You have this book now.{' '}
        <Link href="/requests" className="link">
          See when it is due
        </Link>
      </p>
    );
  }
  const other = book.otherCopies.find(({ myRequest }) => myRequest);
  if (other) {
    return (
      <p className="card text-[17px]">
        {other.myRequest?.status === 'lent'
          ? 'You have another copy of this book now.'
          : 'You have already asked for another copy of this book.'}{' '}
        <Link href={`/books/${other.id}`} className="link">
          See that copy
        </Link>
      </p>
    );
  }
  if (book.terms.barrier === 'trusted_only') {
    return (
      <p className="card text-[17px]">
        Its owner lends this book to trusted readers only. You become one by
        bringing books back on time and in good condition, and by{' '}
        <Link href="/books/offer" className="link">
          lending a book of your own
        </Link>
        .{' '}
        <Link href="/profile" className="link">
          See your standing
        </Link>
      </p>
    );
  }
  if (book.status === 'lent') {
    return (
      <div className="card text-[17px]">
        <p role="status">
          Another reader has this book at the moment.{' '}
          {book.watching
            ? 'We will email you as soon as it is back on the shelf. It goes to whoever asks for it first.'
            : 'You can ask for it once it is back on the shelf, and we can email you when it is.'}
        </p>
        <div className="mt-4">
          <WatchButton bookId={book.id} watching={book.watching} />
        </div>
      </div>
    );
  }
  if (book.status === 'requested') {
    return (
      <p className="card text-[17px]">
        Another reader has asked for this book first. If they do not take it, it
        will be available here again.
      </p>
    );
  }
  if (book.terms.barrier === 'one_at_a_time') {
    return (
      <p className="card text-[17px]">
        You can have one book at a time for now, and you already have one or
        have asked for one. Bringing books back on time and in good condition
        changes that.{' '}
        <Link href="/requests" className="link">
          See my requests
        </Link>
      </p>
    );
  }
  return <RequestForm book={book} />;
}
