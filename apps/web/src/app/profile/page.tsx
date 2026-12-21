import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import type { MyProfile, MyRequest } from '@contract';
import { AccountDetails } from '@/components/account-details';
import { ConfirmButton } from '@/components/confirm-button';
import { Cover } from '@/components/cover';
import { DateSlip, OverdueLabel } from '@/components/date-slip';
import { Notice } from '@/components/narrow-page';
import { OwnProfile } from '@/components/own-profile';
import { ago, days, fullDate, spokenDate } from '@/lib/dates';
import { getMe, read } from '@/lib/server-api';

export const metadata: Metadata = { title: 'My profile' };

export default async function ProfilePage({
  searchParams,
}: PageProps<'/profile'>) {
  const me = await getMe();
  if (!me) redirect('/sign-in?next=/profile');
  if (me.role !== 'reader') redirect('/manage/account');

  const [profile, requests, { error }] = await Promise.all([
    read<MyProfile>('/api/me/profile'),
    read<MyRequest[]>('/api/requests'),
    searchParams,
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
      {error !== undefined && (
        <div className="mb-8">
          <Notice>
            That link has expired or was already used. You can send yourself a
            new one below.
          </Notice>
        </div>
      )}

      <OwnProfile profile={profile} heading="h1" />

      {requests.length === 0 && (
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

      {earlier.length > 0 && (
        <Section title="Earlier requests">
          {earlier.map((request) => (
            <Earlier key={request.id} request={request} />
          ))}
        </Section>
      )}

      <section className="mt-20 border-t-2 border-burgundy pt-10">
        <h2 className="text-[26px]">Your account</h2>
        <div className="mt-7 max-w-[500px]">
          <AccountDetails me={me} path="/profile" />
        </div>
      </section>
    </div>
  );
}

const Section = ({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) => (
  <section className="mt-14">
    <h2 className="text-[26px]">{title}</h2>
    <ul className="mt-5 flex flex-col gap-5">{children}</ul>
  </section>
);

function Loan({ request }: { request: MyRequest }) {
  const { book } = request;
  return (
    <li className="card grid items-center gap-x-7 gap-y-6 sm:grid-cols-[92px_1fr_auto]">
      <Cover book={book} className="w-[92px]" />
      <div className="text-[17px]">
        {request.overdue && <OverdueLabel />}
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
        {request.overdue && request.dueAt && (
          <p className="mt-2">
            It was due on {spokenDate(request.dueAt)}. Please return it now, or
            tell a librarian if you need longer.
          </p>
        )}
        <LibrarianNote note={request.librarianNote} />
      </div>
      {request.dueAt && (
        <DateSlip dueAt={request.dueAt} overdue={request.overdue} />
      )}
    </li>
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
            did. You can ask again once it is back on the shelf.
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

const BookName = ({ book }: { book: MyRequest['book'] }) => (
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
