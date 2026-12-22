import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { BookOffer, MyRequest, WatchedBook } from '@contract';
import { AskForMoreTime } from '@/components/ask-for-more-time';
import { ConfirmButton } from '@/components/confirm-button';
import { Cover } from '@/components/cover';
import { DateSlip, OverdueLabel } from '@/components/date-slip';
import { GiveBack } from '@/components/give-back';
import { WatchButton } from '@/components/watch-button';
import { ago, days, fullDate, spokenDate, spokenDay } from '@/lib/dates';
import { read, requireSignedIn } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My requests' };

/**
 * Every book someone has asked for: now, waiting, and before. And books of
 * their own they offered to lend.
 */
export default async function MyRequestsPage() {
  await requireSignedIn('/requests');
  const [requests, watched, offers] = await Promise.all([
    read<MyRequest[]>('/api/requests'),
    read<WatchedBook[]>('/api/watches'),
    read<BookOffer[]>('/api/offers'),
  ]);
  const loans = requests
    .filter(({ status }) => status === 'lent')
    .sort((a, b) => (a.dueAt ?? '').localeCompare(b.dueAt ?? ''));
  const waiting = requests.filter(({ status }) => status === 'pending');
  const earlier = requests.filter(
    ({ status }) => status !== 'lent' && status !== 'pending',
  );

  return (
    <div className="mx-auto w-full max-w-[860px] px-6 pt-11 pb-28">
      <h1 className="text-[34px]">My requests</h1>

      {requests.length + watched.length + offers.length === 0 && (
        <div className="mt-16 text-center">
          <p className="text-[22px]">You have not asked for a book yet</p>
          <Link href="/books" className="btn btn-solid mt-6">
            See the books in your city
          </Link>
        </div>
      )}

      {loans.length > 0 && (
        <Section title="With you now">
          {loans.map((request) => (
            <Loan key={request.id} request={request} />
          ))}
        </Section>
      )}

      {waiting.length > 0 && (
        <Section title="Waiting for an answer">
          {waiting.map((request) => (
            <Waiting key={request.id} request={request} />
          ))}
        </Section>
      )}

      {watched.length > 0 && (
        <Section title="Books you are waiting for">
          {watched.map((one) => (
            <Watched key={one.book.id} watched={one} />
          ))}
        </Section>
      )}

      {offers.length > 0 && (
        <Section id="offers" title="Books you offered">
          {offers.map((offer) => (
            <Offered key={offer.id} offer={offer} />
          ))}
        </Section>
      )}

      {earlier.length > 0 && (
        <Section title="Earlier requests">
          {earlier.map((request) => (
            <Earlier key={request.id} request={request} />
          ))}
        </Section>
      )}

      <p className="mt-16 text-[17px]">
        Have a book you could lend to other readers?{' '}
        <Link href="/books/offer" className="link">
          Offer it to the club
        </Link>
      </p>
    </div>
  );
}

const Section = ({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: ReactNode;
}) => (
  <section id={id} className="mt-12 scroll-mt-8">
    <h2 className="text-[26px]">{title}</h2>
    <ul className="mt-5 flex flex-col gap-5">{children}</ul>
  </section>
);

/** A book of their own they offered, and what a librarian made of it. */
function Offered({ offer }: { offer: BookOffer }) {
  const { book, answeredAt } = offer;
  return (
    <li className="card grid grid-cols-[60px_1fr] items-start gap-x-6 text-[17px]">
      <Cover
        book={{ ...offer, coverUrl: book?.coverUrl ?? null }}
        className="w-[60px]"
      />
      <div>
        <BookName book={offer} />
        {offer.status === 'pending' && (
          <>
            <p className="mt-2">
              You offered it {ago(offer.offeredAt)}, to lend in{' '}
              <bdi>{offer.city}</bdi>. A librarian will answer soon.
            </p>
            <div className="mt-3">
              <ConfirmButton
                label="Take back this offer"
                question="Take back your offer?"
                yes="Take it back"
                no="Keep it"
                method="DELETE"
                path={`/api/offers/${offer.id}`}
              >
                The librarians will no longer see it. You can offer it again
                later.
              </ConfirmButton>
            </div>
          </>
        )}
        {offer.status === 'listed' && (
          <p className="mt-2">
            A librarian put it on the shelf
            {answeredAt && ` on ${fullDate(answeredAt)}`}. Thank you for lending
            it.{' '}
            {book && !book.removed ? (
              <Link href={`/books/${book.id}`} className="link">
                See its page
              </Link>
            ) : (
              'It is no longer on the shelves.'
            )}
          </p>
        )}
        {offer.status === 'declined' && (
          <>
            <p className="mt-2 text-slate">
              A librarian could not put it on the shelf
              {answeredAt && ` (${fullDate(answeredAt)})`}.
            </p>
            <LibrarianNote note={offer.librarianNote} />
          </>
        )}
      </div>
    </li>
  );
}

function Loan({ request }: { request: MyRequest }) {
  const { book, givenBack } = request;
  // Once they say it is back, it is not for them to chase any more.
  const saidBack = givenBack?.status === 'pending';
  const overdue = request.overdue && !saidBack;
  return (
    <li className="card grid items-center gap-x-7 gap-y-6 sm:grid-cols-[92px_1fr_auto]">
      <Cover book={book} className="w-[92px]" />
      <div className="text-[17px]">
        {overdue && <OverdueLabel />}
        <BookName book={book} />
        <p className="mt-3">
          It belongs to <bdi>{book.ownerName}</bdi> in{' '}
          <bdi>{book.cityName}</bdi>.
          {request.ownerContact && (
            <>
              {' '}
              Reach them at <bdi>{request.ownerContact}</bdi>.
            </>
          )}
        </p>
        {overdue && request.dueAt && (
          <p className="mt-2">
            It was due on {spokenDate(request.dueAt)}. Please return it now.
          </p>
        )}
        <LibrarianNote note={request.librarianNote} />
        {saidBack ? (
          <SaidBack request={request} />
        ) : (
          <>
            <NotBackYet request={request} />
            <MoreTime request={request} />
            <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
              <GiveBack request={request} />
              {request.moreTime?.status !== 'pending' && (
                <AskForMoreTime request={request} />
              )}
            </div>
          </>
        )}
      </div>
      {request.dueAt && <DateSlip dueAt={request.dueAt} overdue={overdue} />}
    </li>
  );
}

/** They said it is back, and a librarian has not checked yet. */
function SaidBack({ request }: { request: MyRequest }) {
  const { givenBack, book } = request;
  if (!givenBack) return null;
  return (
    <div className="mt-4">
      <p>
        You told us {ago(givenBack.saidAt)} that you gave it back on{' '}
        {spokenDay(givenBack.on)}. A librarian will check with{' '}
        <bdi>{book.ownerName}</bdi> soon.
      </p>
      <div className="mt-3">
        <ConfirmButton
          label="Undo this"
          question="Undo telling us it is back?"
          yes="Undo it"
          no="Keep it"
          method="POST"
          path={`/api/requests/${request.id}/given-back/cancel`}
        >
          It stays on loan to you.{' '}
          {request.overdue
            ? 'It is overdue, so please return it now.'
            : request.dueAt &&
              `It is due back on ${spokenDate(request.dueAt)}.`}
        </ConfirmButton>
      </div>
    </div>
  );
}

/** A librarian could not confirm the last time they said it was back. */
function NotBackYet({ request }: { request: MyRequest }) {
  const { givenBack, book } = request;
  if (givenBack?.status !== 'declined' || !givenBack.answeredAt) return null;
  return (
    <div className="mt-4">
      <p>
        You told us you gave it back on {spokenDay(givenBack.on)}, but{' '}
        {ago(givenBack.answeredAt)} a librarian could not confirm that{' '}
        <bdi>{book.ownerName}</bdi> has it. Once they do, tell us again.
      </p>
      <LibrarianNote note={givenBack.librarianNote} />
    </div>
  );
}

/** What came of asking to keep it longer. */
function MoreTime({ request }: { request: MyRequest }) {
  const { moreTime } = request;
  if (moreTime?.status === 'pending') {
    return (
      <div className="mt-4">
        <p>
          You asked {ago(moreTime.askedAt)} to keep it until{' '}
          {spokenDate(moreTime.until)}. A librarian will answer soon, and until
          then the date stays as it is.
        </p>
        <div className="mt-3">
          <ConfirmButton
            label="Cancel this request"
            question="Cancel your request for more time?"
            yes="Cancel my request"
            no="Keep it"
            method="POST"
            path={`/api/requests/${request.id}/more-time/cancel`}
          >
            {request.overdue
              ? 'The book is overdue, so please return it now.'
              : request.dueAt &&
                `The book is still due back on ${spokenDate(request.dueAt)}.`}
          </ConfirmButton>
        </div>
      </div>
    );
  }
  if (!moreTime?.answeredAt) return null;
  return (
    <div className="mt-4">
      <p>
        {moreTime.status === 'granted'
          ? `You were given more time ${ago(moreTime.answeredAt)}.`
          : `You asked for more time, and we had to say no ${ago(moreTime.answeredAt)}.`}
      </p>
      <LibrarianNote note={moreTime.librarianNote} />
    </div>
  );
}

function Waiting({ request }: { request: MyRequest }) {
  return (
    <li className="card grid grid-cols-[60px_1fr] items-start gap-x-6 text-[17px]">
      <Cover book={request.book} className="w-[60px]" />
      <div>
        <BookName book={request.book} />
        <p className="mt-2">
          Asked {ago(request.createdAt)}, for {days(request.requestedDays)}.{' '}
          {request.position === 1
            ? 'You are next in line.'
            : `You are number ${request.position} in line.`}
        </p>
        <div className="mt-3">
          <ConfirmButton
            label="Cancel this request"
            question="Cancel your request?"
            yes="Cancel my request"
            no="Keep it"
            method="POST"
            path={`/api/requests/${request.id}/cancel`}
          >
            If someone else asks for it, they will be ahead of you.
          </ConfirmButton>
        </div>
      </div>
    </li>
  );
}

function Watched({ watched: { book, toldAt } }: { watched: WatchedBook }) {
  return (
    <li className="card grid grid-cols-[60px_1fr] items-start gap-x-6 text-[17px]">
      <Cover book={book} className="w-[60px]" />
      <div>
        <BookName book={book} />
        {toldAt ? (
          <p className="mt-2">
            It is back on the shelf.{' '}
            <Link href={`/books/${book.id}`} className="link">
              Ask for it
            </Link>{' '}
            before someone else does.
          </p>
        ) : (
          <>
            <p className="mt-2">
              Another reader has it. We will email you when it is back.
            </p>
            <div className="mt-3">
              <WatchButton bookId={book.id} watching />
            </div>
          </>
        )}
      </div>
    </li>
  );
}

function Earlier({ request }: { request: MyRequest }) {
  const { status, book, respondedAt, returnedAt } = request;
  return (
    <li className="grid grid-cols-[60px_1fr] items-start gap-x-6 text-[17px]">
      <Cover book={book} className="w-[60px]" />
      <div>
        <BookName book={book} />
        {status === 'returned' && returnedAt && (
          <p className="mt-1.5 text-slate">
            Returned on {fullDate(returnedAt)}. Thank you.
          </p>
        )}
        {status === 'cancelled' && (
          <p className="mt-1.5 text-slate">You cancelled this request.</p>
        )}
        {status === 'passed_over' && (
          <div className="panel mt-3">
            Sorry, this book went to another reader who asked for it before you
            did.{' '}
            {book.listed && (
              <>
                You can ask again once it is back on the shelf, and{' '}
                <Link
                  href={`/books/${book.id}`}
                  className="underline underline-offset-[3px]"
                >
                  its page
                </Link>{' '}
                can tell you when that is.
              </>
            )}
          </div>
        )}
        {status === 'declined' && (
          <>
            <p className="mt-1.5 text-slate">
              We had to say no to this one
              {respondedAt && ` on ${fullDate(respondedAt)}`}.
            </p>
            <LibrarianNote note={request.librarianNote} />
          </>
        )}
      </div>
    </li>
  );
}

const BookName = ({
  book,
}: {
  book: Pick<MyRequest['book'], 'title' | 'author'>;
}) => (
  <h3 dir="auto" className="text-[21px] leading-snug">
    {book.title}
    {book.author && (
      <span className="block text-[17px] text-slate">{book.author}</span>
    )}
  </h3>
);

const LibrarianNote = ({ note }: { note: string | null }) =>
  note && (
    <blockquote className="mt-3 border-l-[3px] border-burgundy pl-4">
      <span className="text-[15px] text-slate">The librarian wrote</span>
      <p dir="auto" className="font-hand text-[19px] whitespace-pre-line">
        {note}
      </p>
    </blockquote>
  );
