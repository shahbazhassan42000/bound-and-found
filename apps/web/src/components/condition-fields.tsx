'use client';

import type { Condition, Review } from '@contract';
import type { Problem } from '@/lib/client-api';
import { CONDITION } from '@/lib/trust';
import { ChoiceChip, TextArea } from './form';

interface Props {
  condition: Condition | undefined;
  onChoose: (condition: Condition) => void;
  /** What was said before, when it is being changed. */
  before?: Review | null;
  problem: Problem | null;
}

const NEXT: Partial<Record<Condition, string>> = {
  damaged:
    'It goes on their card, and we email them and the owner. If it needs mending, hide the book from its page until it is ready.',
  lost: 'It goes on their card, and we email them and the owner. The book is hidden from readers. If it turns up, change this and show it again.',
};

/** How a book came back. Whoever lent it checks with its owner. */
export function ConditionFields({
  condition,
  onChoose,
  before,
  problem,
}: Props) {
  return (
    <>
      <fieldset>
        <legend className="label">What condition is it in?</legend>
        <div className="flex flex-wrap gap-3">
          {(Object.keys(CONDITION) as Condition[]).map((value) => (
            <ChoiceChip
              key={value}
              name="condition"
              value={value}
              required
              checked={condition === value}
              onChange={() => onChoose(value)}
            >
              {CONDITION[value]}
            </ChoiceChip>
          ))}
        </div>
        <p role="status" className="hint">
          {(condition && NEXT[condition]) ??
            'Ask the owner if you have not seen it yourself.'}
        </p>
      </fieldset>
      <TextArea
        label="Remarks (optional)"
        name="note"
        maxLength={500}
        defaultValue={before?.note ?? ''}
        hint="Such as torn pages or a stained cover. The reader sees this on their card, and so do librarians."
        problem={problem}
      />
    </>
  );
}
