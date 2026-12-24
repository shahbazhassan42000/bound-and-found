'use client';

import { useRouter } from 'next/navigation';
import { Field, FormProblem, TextArea } from '@/components/form';
import { TrustedOnly } from '@/components/owner-fields';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

interface Props {
  /** Where they live, which is likely where the book is. */
  city: string;
  /** The phone number on their profile, if they gave one. */
  contact: string;
  cities: string[];
}

export function OfferForm({ city, contact, cities }: Props) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={submit(async (form) => {
        await send('POST', '/api/offers', Object.fromEntries(form));
        router.push('/requests#offers');
        router.refresh();
      })}
    >
      <Field
        label="Title"
        name="title"
        required
        maxLength={200}
        problem={problem}
      />
      <Field
        label="Author (optional)"
        name="author"
        maxLength={120}
        problem={problem}
      />
      <Field
        label="The city the book is in"
        name="city"
        required
        minLength={2}
        maxLength={60}
        list="offer-cities"
        defaultValue={city}
        hint="Readers in this city will be able to borrow it."
        problem={problem}
      />
      <datalist id="offer-cities">
        {cities.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <Field
        label="How can a borrower reach you? (optional)"
        name="contact"
        maxLength={160}
        defaultValue={contact}
        hint="A phone number or an email. Only librarians, and the reader who borrows it, will see it."
        problem={problem}
      />
      <Field
        label="Days it can be borrowed for"
        name="borrowDays"
        type="number"
        inputMode="numeric"
        required
        min={1}
        max={365}
        defaultValue={30}
        hint="Thirty is usual. Allow longer for a thick book."
        problem={problem}
      />
      <TrustedOnly />
      <TextArea
        label="Anything else (optional)"
        name="note"
        maxLength={500}
        hint="What state it is in, or anything else a librarian should know. Only librarians will see this."
        problem={problem}
      />
      <p className="text-[17px]">
        Once it is on the shelf, readers in its city will see your name as its
        owner. The book stays yours, and the borrower brings it back to you.
      </p>
      <FormProblem problem={problem} />
      <button
        type="submit"
        className="btn btn-solid self-start"
        disabled={busy}
      >
        Offer this book
      </button>
    </form>
  );
}
