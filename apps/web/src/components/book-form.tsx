'use client';

import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import type { ManagedBook, ManagedOffer } from '@contract';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { AlreadyListed, useListed } from './already-listed';
import { type CoverChoice, CoverPicker } from './cover-picker';
import { Field, FormProblem } from './form';
import { OwnerFields, ownerFromOffer } from './owner-fields';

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
  const { listed, check, sayDifferent } = useListed(title, !book);
  const noticeId = useId();

  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={submit(async (form) => {
        if (await check()) {
          // Once it has been drawn. It may not have been there before.
          requestAnimationFrame(() =>
            document.getElementById(noticeId)?.focus(),
          );
          return;
        }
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
      <div>
        <Field
          label="Title"
          name="title"
          required
          maxLength={200}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          hint={
            book &&
            book.copies > 1 &&
            `The title, author and cover change on all ${book.copies} copies of this book. The rest is about this copy.`
          }
          problem={problem}
        />
        <div id={noticeId} role="status" tabIndex={-1} className="scroll-mt-6">
          {listed.length > 0 && (
            <div className="pt-5">
              <AlreadyListed
                books={listed}
                offerId={offer?.id}
                onDifferent={sayDifferent}
              />
            </div>
          )}
        </div>
      </div>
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
      <OwnerFields
        owner={offer ? ownerFromOffer(offer) : (book ?? previous)}
        borrowDays={book?.borrowDays ?? offer?.borrowDays ?? 30}
        trustedOnly={book?.trustedOnly ?? offer?.trustedOnly ?? false}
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
        {book
          ? 'Save changes'
          : offer
            ? 'Put it on the shelf'
            : 'Add this book'}
      </button>
    </form>
  );
}
