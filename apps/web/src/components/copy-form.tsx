'use client';

import { useRouter } from 'next/navigation';
import type { ManagedBook, ManagedOffer } from '@contract';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { FormProblem } from './form';
import { OwnerFields, ownerFromOffer } from './owner-fields';

interface Props {
  /** The copy that is already listed. */
  book: ManagedBook;
  /** A reader's offer of their own copy, to start the form from. */
  offer: ManagedOffer | null;
  cities: string[];
}

/** Adds someone else's copy of a book. All it needs is whose it is. */
export function CopyForm({ book, offer, cities }: Props) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={submit(async (form) => {
        const added = await send<ManagedBook>(
          'POST',
          `/api/manage/books/${book.id}/copies`,
          Object.fromEntries(form),
        );
        router.push(`/manage/books/${added.id}`);
        router.refresh();
      })}
    >
      <OwnerFields
        owner={offer ? ownerFromOffer(offer) : undefined}
        borrowDays={offer?.borrowDays ?? book.borrowDays}
        trustedOnly={offer?.trustedOnly ?? false}
        cities={cities}
        problem={problem}
      />
      {offer && <input type="hidden" name="offerId" value={offer.id} />}
      <FormProblem problem={problem} />
      <button
        type="submit"
        className="btn btn-solid self-start"
        disabled={busy}
      >
        {offer ? 'Put it on the shelf' : 'Add this copy'}
      </button>
    </form>
  );
}
