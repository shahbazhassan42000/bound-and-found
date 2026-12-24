import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ManagedBook } from '@contract';
import { send } from '@/lib/client-api';
import { withQuery } from '@/lib/paths';
import { Cover } from './cover';

const PAUSE_IN_TYPING = 400;

/** Books the library has by nearly this title. None, if it cannot be asked. */
const findListed = (title: string, signal?: AbortSignal) =>
  send<ManagedBook[]>(
    'GET',
    withQuery('/api/manage/books/listed', { title }),
    undefined,
    signal,
  ).catch(() => []);

/**
 * Looks for a title among the books already listed, once it stops changing.
 * `check` asks straight away, for someone who is quicker than that.
 */
export function useListed(typed: string, wanted: boolean) {
  const [answer, setAnswer] = useState<{
    title: string;
    books: ManagedBook[];
  }>();
  const [different, setDifferent] = useState<string>();
  const title = typed.trim();
  const looking = wanted && title.length >= 2 && different !== title;

  useEffect(() => {
    if (!looking) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      const books = await findListed(title, stop.signal);
      if (!stop.signal.aborted) setAnswer({ title, books });
    }, PAUSE_IN_TYPING);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [looking, title]);

  return {
    listed: looking && answer?.title === title ? answer.books : [],
    /** Whether it is there already, as far as anyone has said. */
    check: async () => {
      if (!wanted || !title || different === title) return false;
      const books = await findListed(title);
      setAnswer({ title, books });
      return books.length > 0;
    },
    /** They looked, and theirs is another book. */
    sayDifferent: () => setDifferent(title),
  };
}

interface Props {
  books: ManagedBook[];
  /** The offer being answered. It goes along, so that the copy answers it. */
  offerId?: number;
  onDifferent: () => void;
}

/** Says that a book is in the library, with the way to add a copy of it. */
export function AlreadyListed({ books, offerId, onDifferent }: Props) {
  return (
    <div className="card text-[17px]">
      <p className="text-[20px]">This book looks to be in the library already</p>
      <p className="mt-1 text-slate">
        The title is the same, or almost. If you have another copy of the book,
        add it to the book that is there. Then readers find every copy in one
        place.
      </p>
      <ul className="mt-5 flex flex-col gap-6">
        {books.map((book) => (
          <li key={book.id} className="grid grid-cols-[52px_1fr] gap-x-5">
            <Cover book={book} className="w-[52px]" />
            <div>
              <p className="text-[19px] leading-snug">
                <bdi>{book.title}</bdi>
              </p>
              {book.author && (
                <p dir="auto" className="text-slate">
                  {book.author}
                </p>
              )}
              <p className="text-slate">
                <bdi>{book.ownerName}</bdi>, <bdi>{book.city.name}</bdi>
                {book.copies > 1 && `. ${book.copies} copies in all`}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                <Link
                  href={withQuery(`/manage/books/${book.id}`, {
                    offer: offerId,
                  })}
                  className="btn btn-solid"
                >
                  Go to this book
                </Link>
                <Link
                  href={withQuery(`/manage/books/${book.id}/copies/new`, {
                    offer: offerId,
                  })}
                  className="link"
                >
                  Add a copy now
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className="link mt-6" onClick={onDifferent}>
        Mine is a different book
      </button>
    </div>
  );
}
