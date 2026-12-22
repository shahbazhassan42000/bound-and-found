'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { ManagedBook } from '@contract';
import { BookForm } from '@/components/book-form';

/** Starts a clean form after each book, since they tend to arrive in piles. */
export function AddBooks({ cities }: { cities: string[] }) {
  const [last, setLast] = useState<ManagedBook>();
  return (
    <>
      <div role="status">
        {last && (
          <p className="panel mb-10">
            <Link href={`/manage/books/${last.id}`} className="underline">
              <bdi>{last.title}</bdi>
            </Link>{' '}
            is on the shelf in <bdi>{last.city.name}</bdi>. Add another below,
            or{' '}
            <Link href="/manage/books" className="underline">
              see all the books
            </Link>
            .
          </p>
        )}
      </div>
      <BookForm
        key={last?.id}
        cities={cities}
        previous={last}
        onAdded={(book) => {
          setLast(book);
          window.scrollTo(0, 0);
        }}
      />
    </>
  );
}
