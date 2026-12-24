import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ManagedBook, ManagedOffer } from '@contract';
import { CopyForm } from '@/components/copy-form';
import { Cover } from '@/components/cover';
import { ReaderContact } from '@/components/reader-contact';
import { ago } from '@/lib/dates';
import { idIn, withQuery } from '@/lib/paths';
import { getCities, read, readIfThere, requireStaff } from '@/lib/server-api';

export const metadata: Metadata = { title: 'Add a copy' };

/** With ?offer=, the copy is one a reader offered, and the form starts from it. */
export default async function NewCopyPage({
  params,
  searchParams,
}: PageProps<'/manage/books/[id]/copies/new'>) {
  await requireStaff();
  const { id } = await params;
  const offerId = idIn((await searchParams).offer);
  const [book, cities, offer] = await Promise.all([
    read<ManagedBook>(`/api/manage/books/${encodeURIComponent(id)}`),
    getCities(),
    offerId ? readIfThere<ManagedOffer>(`/api/manage/offers/${offerId}`) : null,
  ]);
  // That page says who answered it, or that it has gone.
  if (offerId && offer?.status !== 'pending') {
    redirect(withQuery('/manage/books/new', { offer: offerId }));
  }

  return (
    <div className="mx-auto w-full max-w-[640px] px-6 pt-10 pb-28">
      <Link
        href={withQuery(`/manage/books/${book.id}`, { offer: offerId })}
        className="link text-[17px]"
      >
        Back to the book
      </Link>
      <div className="mt-6 grid grid-cols-[72px_1fr] items-start gap-x-6">
        <Cover book={book} className="w-[72px]" />
        <div>
          <h1 className="text-[34px] leading-tight">
            Add a copy of <bdi>{book.title}</bdi>
          </h1>
          {book.author && (
            <p dir="auto" className="mt-1 text-[17px] text-slate">
              {book.author}
            </p>
          )}
        </div>
      </div>
      <p className="mt-5 text-[17px]">
        {offer ? (
          <>
            Offered {ago(offer.offeredAt)} by{' '}
            <ReaderContact reader={offer.reader} />. We will email them when it
            is on the shelf.
          </>
        ) : (
          'The title, author and cover are there already. Say whose copy this is. It is lent on its own, whoever has the others.'
        )}
      </p>
      <div className="mt-9">
        <CopyForm
          book={book}
          offer={offer}
          cities={cities.map(({ name }) => name)}
        />
      </div>
    </div>
  );
}
