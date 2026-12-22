import type { Metadata } from 'next';
import Link from 'next/link';
import type { ManagedOffer } from '@contract';
import { BookForm } from '@/components/book-form';
import { ReaderContact } from '@/components/reader-contact';
import { ago, days } from '@/lib/dates';
import { single } from '@/lib/paths';
import { getCities, readIfThere, requireStaff } from '@/lib/server-api';
import { AddBooks } from './add-books';

export const metadata: Metadata = { title: 'Add a book' };

/** With ?offer=, the book is one a reader offered, and the form starts from it. */
export default async function NewBookPage({
  searchParams,
}: PageProps<'/manage/books/new'>) {
  await requireStaff();
  const offerId = Number(single((await searchParams).offer));
  const asked = Number.isSafeInteger(offerId) && offerId > 0;
  const [cities, offer] = await Promise.all([
    getCities(),
    asked ? readIfThere<ManagedOffer>(`/api/manage/offers/${offerId}`) : null,
  ]);
  const names = cities.map(({ name }) => name);

  return (
    <div className="mx-auto w-full max-w-[640px] px-6 pt-10 pb-28">
      <Link
        href={asked ? '/manage/requests#offers' : '/manage/books'}
        className="link text-[17px]"
      >
        {asked ? 'Back to the requests' : 'Back to all books'}
      </Link>
      {!asked ? (
        <>
          <h1 className="mt-6 text-[34px]">Add a book</h1>
          <div className="mt-8">
            <AddBooks cities={names} />
          </div>
        </>
      ) : offer?.status === 'pending' ? (
        <>
          <h1 dir="auto" className="mt-6 text-[34px] leading-tight">
            Put {offer.title} on the shelf
          </h1>
          <OfferedBy offer={offer} />
          <div className="mt-9">
            <BookForm cities={names} offer={offer} />
          </div>
        </>
      ) : (
        <Answered offer={offer} />
      )}
    </div>
  );
}

function OfferedBy({ offer }: { offer: ManagedOffer }) {
  return (
    <div className="mt-4 text-[17px]">
      <p>
        Offered {ago(offer.offeredAt)} by{' '}
        <ReaderContact reader={offer.reader} />, to lend in{' '}
        <bdi>{offer.city}</bdi> for {days(offer.borrowDays)}.
      </p>
      {offer.readerNote && (
        <p
          dir="auto"
          className="mt-2 font-hand text-[19px] leading-snug whitespace-pre-line"
        >
          “{offer.readerNote}”
        </p>
      )}
      <p className="mt-3 text-slate">
        The form is filled in from the offer. Check it, choose a cover, and put
        it on the shelf. We will email them when it is there.
      </p>
    </div>
  );
}

/** Someone else got there first, or the reader took the offer back. */
function Answered({ offer }: { offer: ManagedOffer | null }) {
  const who = offer?.answeredByName ?? 'A librarian';
  return (
    <div className="mt-6">
      <h1 className="text-[34px]">
        {offer ? 'This offer has been answered' : 'This offer has gone'}
      </h1>
      <p className="mt-3 text-[17px]">
        {!offer ? (
          'The reader may have taken it back.'
        ) : offer.status === 'listed' ? (
          <>
            {who} put <bdi>{offer.title}</bdi> on the shelf
            {offer.answeredAt && ` ${ago(offer.answeredAt)}`}.{' '}
            {offer.book && (
              <Link href={`/manage/books/${offer.book.id}`} className="link">
                See the book
              </Link>
            )}
          </>
        ) : (
          <>
            {who} declined <bdi>{offer.title}</bdi>
            {offer.answeredAt && ` ${ago(offer.answeredAt)}`}.
          </>
        )}
      </p>
    </div>
  );
}
