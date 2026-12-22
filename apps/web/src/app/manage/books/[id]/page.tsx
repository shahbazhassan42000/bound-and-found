import type { Metadata } from 'next';
import Link from 'next/link';
import type { Loan, ManagedBook, Page } from '@contract';
import { BookSpread } from '@/components/book-spread';
import { BookStanding } from '@/components/book-standing';
import { LoanHistory } from '@/components/loan-history';
import { Pager, pageOf } from '@/components/pager';
import { ShelfButton } from '@/components/shelf-button';
import { days, fullDate } from '@/lib/dates';
import { single, withQuery } from '@/lib/paths';
import { read, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'A book' };

const PER_PAGE = 20;

/** Everything the library knows about one book, and everyone who has had it. */
export default async function PreviewBookPage({
  params,
  searchParams,
}: PageProps<'/manage/books/[id]'>) {
  await requireStaff();
  const { id } = await params;
  const page = pageOf(single((await searchParams).page));
  const [book, history] = await Promise.all([
    read<ManagedBook>(`/api/manage/books/${encodeURIComponent(id)}`),
    read<Page<Loan>>(withQuery('/api/manage/loans', { book: id, page })),
  ]);

  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-10 pb-28">
      <Link href="/manage/books" className="link text-[17px]">
        Back to all books
      </Link>
      <BookSpread
        book={book}
        facts={{
          Now: <BookStanding book={book} />,
          Owner: <bdi>{book.ownerName}</bdi>,
          Contact: book.ownerContact && <bdi>{book.ownerContact}</bdi>,
          City: <bdi>{book.city.name}</bdi>,
          'Usual loan': days(book.borrowDays),
          Added: (
            <>
              {fullDate(book.addedAt)}
              {book.addedByName && (
                <>
                  {' '}
                  by <bdi>{book.addedByName}</bdi>
                </>
              )}
            </>
          ),
        }}
      >
        <div className="split mt-9">
          <Link
            href={`/manage/books/${book.id}/edit`}
            className="btn btn-solid"
          >
            Edit this book
          </Link>
          <ShelfButton book={book} className="btn btn-outline" />
        </div>
      </BookSpread>

      <section className="mt-16">
        <h2 className="text-[26px]">Lending history</h2>
        {history.total === 0 ? (
          <p className="mt-2 text-[17px] text-slate">
            Nobody has borrowed it yet.
          </p>
        ) : (
          <>
            <p className="mt-1 mb-5 text-[17px] text-slate">
              {history.total === 1
                ? 'Lent once'
                : `Lent ${history.total} times`}
            </p>
            <LoanHistory loans={history.items} of="book" />
          </>
        )}
        <Pager
          page={page}
          total={history.total}
          perPage={PER_PAGE}
          hrefFor={(next) =>
            withQuery(`/manage/books/${book.id}`, { page: next })
          }
        />
      </section>
    </div>
  );
}
