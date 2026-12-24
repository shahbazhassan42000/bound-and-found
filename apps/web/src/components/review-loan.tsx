'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Condition, Loan } from '@contract';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { ConditionFields } from './condition-fields';
import { Dialog } from './dialog';
import { FormProblem } from './form';

/**
 * Says how a book came back once it is on the shelf again. Owners often find a
 * torn page later, and a librarian can be wrong.
 */
export function ReviewLoan({ loan }: { loan: Loan }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const disputed = loan.review?.owner?.agrees === false;
  return (
    <>
      <button
        type="button"
        className="link text-[15px]"
        onClick={() => setOpen(true)}
      >
        {disputed
          ? 'Look at it again'
          : loan.review
            ? 'Change the remarks'
            : 'Say how it came back'}
        <span className="sr-only">: {loan.book.title}</span>
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={
          <>
            How did <bdi>{loan.book.title}</bdi> come back?
          </>
        }
      >
        <ReviewForm loan={loan} onClose={close} />
      </Dialog>
    </>
  );
}

function ReviewForm({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const [condition, setCondition] = useState<Condition | undefined>(
    loan.review?.condition,
  );
  return (
    <form
      className="mt-3 flex flex-col gap-6 text-left"
      onSubmit={submit(async (form) => {
        await send(
          'PUT',
          `/api/manage/requests/${loan.requestId}/review`,
          Object.fromEntries(form),
        );
        onClose();
        router.refresh();
      })}
    >
      {loan.review?.owner?.agrees === false && (
        <div className="text-[17px]">
          <p>
            The owner says this is not right:{' '}
            <bdi className="font-hand text-[19px]">
              “{loan.review.owner.note}”
            </bdi>
          </p>
          <p className="mt-2">
            Check with them, then save it, changed or as it is. We will email
            them what you decide.
          </p>
        </div>
      )}
      <ConditionFields
        condition={condition}
        onChoose={setCondition}
        before={loan.review}
        problem={problem}
      />
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Save
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Go back
        </button>
      </div>
    </form>
  );
}
