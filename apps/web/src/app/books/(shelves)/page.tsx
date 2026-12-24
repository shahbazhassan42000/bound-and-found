import type { Metadata } from 'next';
import Link from 'next/link';
import type { CatalogueBook, Page } from '@contract';
import { CityPicker } from '@/components/city-picker';
import { Cover } from '@/components/cover';
import { NarrowPage } from '@/components/narrow-page';
import { Pager, pageOf } from '@/components/pager';
import { Search } from '@/components/search';
import { BY_TITLE, STATUS } from '@/lib/book-status';
import { oneOf, single, withQuery } from '@/lib/paths';
import { getCities, read, requireSignedIn } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Books' };

const PER_PAGE = 24;

export default async function BooksPage({ searchParams }: PageProps<'/books'>) {
  const me = await requireSignedIn();

  // Google and SAML do not say where someone lives, and librarians never had to.
  if (!me.city) {
    return (
      <NarrowPage
        title="Which city are you in?"
        intro="Books are lent by hand, so you see the ones near you. You can change this at any time."
      >
        <CityPicker cities={await getCities()} city={null} signedIn />
      </NarrowPage>
    );
  }

  const query = await searchParams;
  const q = single(query.q).slice(0, 100);
  const status = oneOf(STATUS, single(query.status));
  const page = pageOf(single(query.page));
  const { items, total } = await read<Page<CatalogueBook>>(
    withQuery('/api/books', { q, status, page }),
  );

  return (
    <div className="w-full px-6 pt-11 pb-28 md:px-[83px]">
      <h1 className="text-center text-[34px]">
        Books in <bdi>{me.city.name}</bdi>
      </h1>
      <div className="mt-7">
        <Search
          path="/books"
          prompt={BY_TITLE}
          q={q}
          filter={{ name: 'status', value: status, choices: STATUS }}
        />
      </div>
      {items.length > 0 ? (
        <>
          <ul className="shelves mt-14">
            {items.map((book) => (
              <li key={book.id}>
                <OnShelf book={book} />
              </li>
            ))}
          </ul>
          <Pager
            page={page}
            total={total}
            perPage={PER_PAGE}
            hrefFor={(next) => withQuery('/books', { q, status, page: next })}
          />
        </>
      ) : (
        <Nothing city={me.city.name} q={q} filtered={Boolean(q || status)} />
      )}
      <p className="mt-16 text-center text-[17px]">
        Have a book you could lend to readers here?{' '}
        <Link href="/books/offer" className="link">
          Offer it to the club
        </Link>
      </p>
    </div>
  );
}

function OnShelf({ book }: { book: CatalogueBook }) {
  const free = book.status === 'available';
  return (
    <Link href={`/books/${book.id}`} className="group block h-full rounded-md">
      <span className="on-shelf">
        <Cover
          book={book}
          className={`w-[128px] origin-bottom transition-transform duration-200 group-hover:scale-[1.04] ${free ? '' : 'opacity-55'}`}
        />
      </span>
      <span className="mt-4 block px-2 text-center">
        <span
          dir="auto"
          className="line-clamp-2 text-[17px] leading-snug group-hover:text-burgundy"
        >
          {book.title}
        </span>
        {book.author && (
          <span
            dir="auto"
            className="mt-0.5 line-clamp-1 text-[15px] text-slate"
          >
            {book.author}
          </span>
        )}
        <span
          className={`mt-1 block font-hand text-[17px] ${free ? 'text-burgundy' : 'text-slate'}`}
        >
          {book.myRequest
            ? { pending: 'You asked for this', lent: 'You have this' }[
                book.myRequest.status
              ]
            : STATUS[book.status]}
        </span>
        {book.trustedOnly && (
          <span className="block text-[15px] text-slate">
            For trusted readers
          </span>
        )}
        {book.copies > 1 && (
          <span className="block text-[15px] text-slate">
            {book.copies} copies
          </span>
        )}
      </span>
    </Link>
  );
}

function Nothing({
  city,
  q,
  filtered,
}: {
  city: string;
  q: string;
  filtered: boolean;
}) {
  return (
    <div className="mx-auto mt-20 max-w-[480px] text-center">
      <p className="text-[24px] leading-snug">
        {q ? (
          <>
            Nothing here matches “<bdi>{q}</bdi>”
          </>
        ) : filtered ? (
          'No books like that right now'
        ) : (
          <>
            No books in <bdi>{city}</bdi> yet
          </>
        )}
      </p>
      {filtered ? (
        <Link href="/books" className="link mt-4 inline-block text-[17px]">
          Show every book
        </Link>
      ) : (
        <p className="mt-4 text-[17px] text-slate">
          A librarian will add the first one, or you can offer one of yours. If
          you live near another city, you can change yours at the top of the
          page.
        </p>
      )}
    </div>
  );
}
