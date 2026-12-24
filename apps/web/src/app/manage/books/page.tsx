import type { Metadata } from 'next';
import Link from 'next/link';
import type { ManagedBook, Page } from '@contract';
import { BookStanding } from '@/components/book-standing';
import { Cover } from '@/components/cover';
import { DeleteBook } from '@/components/delete-book';
import { Pager, pageOf } from '@/components/pager';
import { Search } from '@/components/search';
import { ShelfButton } from '@/components/shelf-button';
import { BY_TITLE, DESK_STATUS } from '@/lib/book-status';
import { days } from '@/lib/dates';
import { oneOf, single, withQuery } from '@/lib/paths';
import { getCities, read, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Manage books' };

const PER_PAGE = 24;

export default async function ManageBooksPage({
  searchParams,
}: PageProps<'/manage/books'>) {
  await requireStaff();
  const query = await searchParams;
  const q = single(query.q).slice(0, 100);
  const status = oneOf(DESK_STATUS, single(query.status));
  const page = pageOf(single(query.page));
  const cities = await getCities();
  const chosen = single(query.city);
  const city = cities.some(({ id }) => String(id) === chosen) ? chosen : '';

  const { items, total } = await read<Page<ManagedBook>>(
    withQuery('/api/manage/books', { q, status, city, page }),
  );

  return (
    <div className="mx-auto w-full max-w-[1000px] px-6 pt-11 pb-28">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-[34px]">Books</h1>
        <Link href="/manage/books/new" className="btn btn-solid">
          Add a book
        </Link>
      </div>
      <div className="mt-8">
        <Search
          path="/manage/books"
          prompt={BY_TITLE}
          q={q}
          filter={{ name: 'status', value: status, choices: DESK_STATUS }}
          also={{ city }}
        >
          {cities.length > 1 && (
            <select
              name="city"
              defaultValue={city}
              aria-label="City"
              className="field min-h-11 w-auto py-1.5"
            >
              <option value="">Every city</option>
              {cities.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Search>
      </div>

      {total === 0 && (
        <p className="mt-16 text-center text-[20px]">
          {q || status || city
            ? 'No books like that'
            : 'No books yet. Add the first one and its city appears for readers.'}
        </p>
      )}
      <ul className="mt-10 divide-y divide-mist">
        {items.map((book) => (
          <li
            key={book.id}
            className="grid grid-cols-[52px_1fr] items-start gap-x-6 gap-y-2 py-5 text-[17px] sm:grid-cols-[52px_1fr_auto]"
          >
            <Cover book={book} className="w-[52px]" />
            <div>
              <h2 className="text-[21px] leading-snug">
                <Link
                  href={`/manage/books/${book.id}`}
                  className="hover:text-burgundy"
                >
                  <bdi>{book.title}</bdi>
                </Link>
              </h2>
              {book.author && (
                <p dir="auto" className="text-slate">
                  {book.author}
                </p>
              )}
              <p className="mt-1 text-slate">
                <bdi>{book.ownerName}</bdi>, <bdi>{book.city.name}</bdi>. Lent
                for {days(book.borrowDays)}.
                {book.copies > 1 && ` One of ${book.copies} copies.`}
              </p>
            </div>
            <div className="col-start-2 sm:col-start-3 sm:max-w-[290px] sm:text-right md:max-w-[380px]">
              <BookStanding book={book} />
              <div className="mt-1.5 flex flex-wrap gap-x-5 gap-y-1 sm:justify-end">
                <Link href={`/manage/books/${book.id}`} className="link">
                  Preview<span className="sr-only">: {book.title}</span>
                </Link>
                <Link href={`/manage/books/${book.id}/edit`} className="link">
                  Edit<span className="sr-only">: {book.title}</span>
                </Link>
                <ShelfButton book={book} className="link" />
                <DeleteBook book={book} className="link" />
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Pager
        page={page}
        total={total}
        perPage={PER_PAGE}
        hrefFor={(next) =>
          withQuery('/manage/books', { q, status, city, page: next })
        }
      />
    </div>
  );
}
