import type { Metadata } from 'next';
import Link from 'next/link';
import type { CatalogueBook } from '@contract';
import { ConfirmButton } from '@/components/confirm-button';
import { Cover } from '@/components/cover';
import { days } from '@/lib/dates';
import { read, requireReader } from '@/lib/server-api';
import { RequestForm } from './request-form';

export const metadata: Metadata = { title: 'Borrow a book' };

export default async function BookPage({ params }: PageProps<'/books/[id]'>) {
  await requireReader();
  const { id } = await params;
  const book = await read<CatalogueBook>(
    `/api/books/${encodeURIComponent(id)}`,
  );

  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-10 pb-28">
      <Link href="/books" className="link text-[17px]">
        Back to the shelves
      </Link>
      <div className="mt-8 grid items-start gap-x-16 gap-y-12 md:grid-cols-[260px_1fr]">
        <div className="on-shelf">
          <Cover book={book} className="w-[210px]" />
        </div>
        <div>
          <h1 dir="auto" className="text-[36px] leading-tight md:text-[42px]">
            {book.title}
          </h1>
          {book.author && (
            <p dir="auto" className="mt-1.5 text-[20px] text-slate">
              {book.author}
            </p>
          )}
          <dl className="mt-7 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[17px]">
            <dt className="text-slate">Owner</dt>
            <dd>
              <bdi>{book.ownerName}</bdi>
            </dd>
            <dt className="text-slate">City</dt>
            <dd>
              <bdi>{book.city.name}</bdi>
            </dd>
            <dt className="text-slate">Usual loan</dt>
            <dd>{days(book.borrowDays)}</dd>
          </dl>
          <div className="mt-10">
            <Borrowing book={book} />
          </div>
        </div>
      </div>
    </div>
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
        <Link href="/profile" className="link">
          See when it is due
        </Link>
      </p>
    );
  }
  if (book.status !== 'available') {
    return (
      <p className="card text-[17px]">
        {book.status === 'lent'
          ? 'Another reader has this book at the moment. You can ask for it once it is back on the shelf.'
          : 'Another reader has asked for this book first. If they do not take it, it will be available here again.'}
      </p>
    );
  }
  return <RequestForm book={book} />;
}
