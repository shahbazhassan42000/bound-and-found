import type { Metadata } from 'next';
import Link from 'next/link';
import type { ManagedBook } from '@contract';
import { BookForm } from '@/components/book-form';
import { ConfirmButton } from '@/components/confirm-button';
import { fullDate } from '@/lib/dates';
import { getCities, read, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Edit a book' };

export default async function EditBookPage({
  params,
}: PageProps<'/manage/books/[id]/edit'>) {
  await requireStaff();
  const { id } = await params;
  const [book, cities] = await Promise.all([
    read<ManagedBook>(`/api/manage/books/${encodeURIComponent(id)}`),
    getCities(),
  ]);

  return (
    <div className="mx-auto w-full max-w-[640px] px-6 pt-10 pb-28">
      <Link href={`/manage/books/${book.id}`} className="link text-[17px]">
        Back to the book
      </Link>
      <h1 className="mt-6 text-[34px]">
        Edit <bdi>{book.title}</bdi>
      </h1>
      <div className="mt-8">
        <BookForm book={book} cities={cities.map(({ name }) => name)} />
      </div>
      <section className="mt-16 border-t border-mist pt-8 text-[17px]">
        <h2 className="text-[24px]">Remove it from the library</h2>
        {book.loan ? (
          <p className="mt-2 text-slate">
            <bdi>{book.loan.reader.name}</bdi> has it until{' '}
            {fullDate(book.loan.dueAt)}. You can remove it once it is back.
          </p>
        ) : (
          <>
            <p className="mt-2 mb-5 text-slate">
              For a book that is not coming back. To keep one from readers for a
              while, hide it instead. Past loans stay in the history.
              {book.copies > 1 && ' Other copies of it stay where they are.'}
            </p>
            <ConfirmButton
              label="Remove this book"
              className="btn btn-outline"
              question={`Remove ${book.title}?`}
              yes="Remove it"
              no="Keep it"
              method="DELETE"
              path={`/api/manage/books/${book.id}`}
              goTo="/manage/books"
            >
              {book.waiting > 0
                ? 'Readers have asked for this book. Their requests will be declined.'
                : 'You can add it again later, but this cannot be undone.'}
            </ConfirmButton>
          </>
        )}
      </section>
    </div>
  );
}
