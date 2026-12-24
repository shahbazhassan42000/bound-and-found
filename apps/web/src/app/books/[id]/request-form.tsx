'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { BookPage } from '@contract';
import { ChoiceChip, Field, FormProblem, TextArea } from '@/components/form';
import { send } from '@/lib/client-api';
import { days } from '@/lib/dates';
import { useAction } from '@/lib/use-action';

export function RequestForm({ book }: { book: BookPage }) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const longest = book.terms.maxDays;
  const usual = Math.min(book.borrowDays, longest);
  const isShorter = usual < book.borrowDays;
  const choices = [usual, usual + 15, usual + 30].filter(
    (count) => count <= longest,
  );
  const [length, setLength] = useState<number | 'other'>(usual);

  return (
    <form
      className="flex flex-col gap-7"
      onSubmit={submit(async (form) => {
        await send('POST', `/api/books/${book.id}/requests`, {
          days: length === 'other' ? form.get('days') : length,
          note: form.get('note'),
        });
        router.refresh();
      })}
    >
      <fieldset>
        <legend className="label">How long do you need it?</legend>
        <div className="flex flex-wrap gap-3">
          {choices.map((count) => (
            <ChoiceChip
              key={count}
              name="length"
              checked={length === count}
              onChange={() => setLength(count)}
            >
              {days(count)}
            </ChoiceChip>
          ))}
          <ChoiceChip
            name="length"
            checked={length === 'other'}
            onChange={() => setLength('other')}
          >
            Another length
          </ChoiceChip>
        </div>
        <p className="hint">
          {isShorter
            ? `You can ask for up to ${days(longest)} for now. Bringing books back on time and in good condition raises that.`
            : `${days(usual)} is usual for this book. Ask for longer if it is a thick one.`}
        </p>
      </fieldset>
      {length === 'other' && (
        <Field
          label="Number of days"
          name="days"
          type="number"
          inputMode="numeric"
          required
          autoFocus
          min={1}
          max={longest}
          problem={problem}
        />
      )}
      <TextArea
        label="Add a note (optional)"
        name="note"
        maxLength={500}
        hint="The librarian will see this."
        problem={problem}
      />
      <FormProblem problem={problem} />
      <button
        type="submit"
        className="btn btn-solid self-start"
        disabled={busy}
      >
        Ask for this book
      </button>
    </form>
  );
}
