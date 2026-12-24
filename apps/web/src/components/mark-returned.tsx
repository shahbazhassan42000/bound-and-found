'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Condition, ManagedRequest } from '@contract';
import { send } from '@/lib/client-api';
import { clubDay, spokenDate } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { ConditionFields } from './condition-fields';
import { Dialog } from './dialog';
import { Field, FormProblem } from './form';
import { LoanPhotos } from './loan-photos';

/** Puts a book back on the shelf, once it really is back. */
export function MarkReturned({ loan }: { loan: ManagedRequest }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => setOpen(true)}
      >
        Mark as returned
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={
          <>
            Is <bdi>{loan.book.title}</bdi> back?
          </>
        }
      >
        <LoanPhotos
          loanId={loan.id}
          photos={loan.photos}
          add="back"
          atDesk
          className="mt-4"
        />
        <ReturnForm loan={loan} onClose={close} />
      </Dialog>
    </>
  );
}

function ReturnForm({
  loan,
  onClose,
}: {
  loan: ManagedRequest;
  onClose: () => void;
}) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const [condition, setCondition] = useState<Condition>();
  return (
    <form
      className="mt-5 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send(
          'POST',
          `/api/manage/requests/${loan.id}/return`,
          Object.fromEntries(form),
        );
        onClose();
        router.refresh();
      })}
    >
      {condition !== 'lost' && (
        <p className="text-[17px]">
          <BackOnTheShelf loan={loan} />
        </p>
      )}
      <ConditionFields
        condition={condition}
        onChoose={setCondition}
        problem={problem}
      />
      {/* Late returns go on the reader's card, so the day has to be right. */}
      {condition !== 'lost' && loan.overdue && loan.dueAt && loan.respondedAt && (
        <Field
          label="Which day did it come back?"
          name="returnedOn"
          type="date"
          required
          {...returnDays(loan)}
          defaultValue={clubDay()}
          hint={<LateFrom loan={loan} />}
          problem={problem}
        />
      )}
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          {condition === 'lost' ? 'Mark it as lost' : 'Yes, it is back'}
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Not yet
        </button>
      </div>
    </form>
  );
}

/** What happens once it is back. */
export function BackOnTheShelf({ loan }: { loan: ManagedRequest }) {
  if (loan.book.hidden) {
    return 'It is hidden, so readers cannot ask for it until you show it to them again.';
  }
  return (
    <>
      It goes back on the shelf, and{' '}
      {loan.watchers === 0
        ? 'other readers can ask for it.'
        : loan.watchers === 1
          ? 'we will email the reader who is waiting for it.'
          : `we will email the ${loan.watchers} readers who are waiting for it.`}
    </>
  );
}

/** A book comes back on a day that has come, since it was lent. */
export const returnDays = (loan: Pick<ManagedRequest, 'respondedAt'>) => ({
  min: clubDay(0, new Date(loan.respondedAt ?? Date.now())),
  max: clubDay(),
});

export const LateFrom = ({ loan }: { loan: ManagedRequest }) =>
  loan.dueAt && (
    <>
      It {loan.overdue ? 'was' : 'is'} due on {spokenDate(loan.dueAt)}. After
      that day, it is shown as late on <bdi>{loan.reader.name}</bdi>’s card.
    </>
  );
