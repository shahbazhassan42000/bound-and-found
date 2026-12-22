import type { Metadata } from 'next';
import Link from 'next/link';
import type { BookPage, CatalogueBook } from '@contract';
import { BookSpread } from '@/components/book-spread';
import { ConfirmButton } from '@/components/confirm-button';
import { WatchButton } from '@/components/watch-button';
import { days, stampDate } from '@/lib/dates';
import { read, requireSignedIn } from '@/lib/server-api';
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
        }}
      >
        <div className="mt-10">
          {book.yours ? <Yours book={book} /> : <Borrowing book={book} />}
        </div>
        <LentBefore book={book} />
      </BookSpread>
    </div>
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

function Borrowing({ book }: { book: CatalogueBook }) {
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
  return <RequestForm book={book} />;
}
