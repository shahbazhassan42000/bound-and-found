import type { ReactNode } from 'react';
import { MagnifiedCover } from './magnified-cover';

interface Props {
  book: {
    id: number;
    title: string;
    author: string | null;
    coverUrl: string | null;
  };
  /** What there is to know about it, by name. Empty ones are left out. */
  facts: Record<string, ReactNode>;
  children: ReactNode;
}

/**
 * One book: its cover on a shelf, and everything about it beside that. Pointing
 * at the cover shows it up close, over the words beside it.
 */
export const BookSpread = ({ book, facts, children }: Props) => (
  <div className="mt-8 grid items-start gap-x-16 gap-y-12 md:grid-cols-[260px_1fr]">
    {/* Beside the words, the shelf stops at the cover's column. */}
    <div className="on-shelf md:after:inset-x-0">
      <MagnifiedCover book={book} className="w-[210px]" />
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
        {Object.entries(facts).map(
          ([name, value]) =>
            value && (
              <div key={name} className="contents">
                <dt className="text-slate">{name}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ),
        )}
      </dl>
      {children}
    </div>
  </div>
);
