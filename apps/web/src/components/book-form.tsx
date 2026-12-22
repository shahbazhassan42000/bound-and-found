'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ManagedBook, ManagedOffer } from '@contract';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { type CoverChoice, CoverPicker } from './cover-picker';
import { Field, FormProblem } from './form';

interface Props {
  /** Left out when adding a new book. */
  book?: ManagedBook;
  /** The last book added. The next one often has the same owner. */
  previous?: ManagedBook;
  /** A reader's offer of a book of their own, to start the form from. */
  offer?: ManagedOffer;
  cities: string[];
  onAdded?: (book: ManagedBook) => void;
}

export function BookForm({ book, previous, offer, cities, onAdded }: Props) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const [title, setTitle] = useState(book?.title ?? offer?.title ?? '');
  const [author, setAuthor] = useState(book?.author ?? offer?.author ?? '');
  const [cover, setCover] = useState<CoverChoice>(
    book?.coverUrl ? { kind: 'saved', url: book.coverUrl } : { kind: 'none' },
  );
  const owner = offer
    ? {
        ownerName: offer.reader.name,
        ownerContact: offer.contact,
        city: { name: offer.city },
      }
    : (book ?? previous);

  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={submit(async (form) => {
        form.delete('cover-choice');
        if (cover.kind === 'own') form.set('cover', cover.picture, 'cover.jpg');
        if (cover.kind === 'found') {
          form.set('coverUrl', cover.suggestion.imageUrl);
        }
        if (cover.kind === 'none') form.set('removeCover', 'true');

        const saved = await (book
          ? send<ManagedBook>('PUT', `/api/manage/books/${book.id}`, form)
          : send<ManagedBook>('POST', '/api/manage/books', form));
        if (onAdded) onAdded(saved);
        else router.push(`/manage/books/${saved.id}`);
        router.refresh();
      })}
    >
      <Field
        label="Title"
        name="title"
        required
        maxLength={200}
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        problem={problem}
      />
      <Field
        label="Author (optional)"
        name="author"
        maxLength={120}
        value={author}
        onChange={(event) => setAuthor(event.target.value)}
        problem={problem}
      />
      <CoverPicker
        book={{ id: book?.id ?? 0, title, author }}
        savedUrl={book?.coverUrl ?? null}
        choice={cover}
        onChoose={setCover}
      />
      <Field
        label="Owner’s name"
        name="ownerName"
        required
        maxLength={120}
        defaultValue={owner?.ownerName}
        problem={problem}
      />
      <Field
        label="How to reach the owner (optional)"
        name="ownerContact"
        maxLength={160}
        defaultValue={owner?.ownerContact ?? ''}
        hint="A phone number or an email. Only librarians, and the reader who has the book, can see it."
        problem={problem}
      />
      <Field
        label="City the owner lives in"
        name="city"
        required
        minLength={2}
        maxLength={60}
        list="book-cities"
        defaultValue={owner?.city.name}
        hint="Readers in this city will see the book. A new city is added when you save."
        problem={problem}
      />
      <datalist id="book-cities">
        {cities.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <Field
        label="Days it can be borrowed for"
        name="borrowDays"
        type="number"
        inputMode="numeric"
        required
        min={1}
        max={365}
        defaultValue={book?.borrowDays ?? offer?.borrowDays ?? 30}
        hint="Thirty is usual. Allow longer for a thick book."
        problem={problem}
      />
      {offer && <input type="hidden" name="offerId" value={offer.id} />}
      <FormProblem problem={problem} />
      <button
        type="submit"
        className="btn btn-solid self-start"
        disabled={busy}
      >
        {book
          ? 'Save changes'
          : offer
            ? 'Put it on the shelf'
            : 'Add this book'}
      </button>
    </form>
  );
}
