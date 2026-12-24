'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Loan, SettledAs } from '@contract';
import { send } from '@/lib/client-api';
import { SETTLED } from '@/lib/trust';
import { useAction } from '@/lib/use-action';
import { ConfirmButton } from './confirm-button';
import { Dialog } from './dialog';
import { ChoiceChip, FormProblem, TextArea } from './form';

/** For a book that was damaged or lost, once the reader has put it right. */
export function SettleLoan({ loan }: { loan: Loan }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  if (loan.review?.settled) {
    return (
      <ConfirmButton
        label="It was not put right"
        className="link text-[15px]"
        question="Take this back?"
        yes="It was not put right"
        no="Go back"
        method="DELETE"
        path={`/api/manage/requests/${loan.requestId}/settled`}
      >
        <p className="text-left">
          The points it cost them count in full again. We do not email them.
        </p>
      </ConfirmButton>
    );
  }
  return (
    <>
      <button
        type="button"
        className="link text-[15px]"
        onClick={() => setOpen(true)}
      >
        They put it right
        <span className="sr-only">: {loan.book.title}</span>
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={
          <>
            How was <bdi>{loan.book.title}</bdi> put right?
          </>
        }
      >
        <SettleForm loan={loan} onClose={close} />
      </Dialog>
    </>
  );
}

function SettleForm({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const [as, setAs] = useState<SettledAs>();
  return (
    <form
      className="mt-3 flex flex-col gap-6 text-left"
      onSubmit={submit(async (form) => {
        await send(
          'PUT',
          `/api/manage/requests/${loan.requestId}/settled`,
          Object.fromEntries(form),
        );
        onClose();
        router.refresh();
      })}
    >
      <p className="text-[17px]">
        Check with the owner first. The reader gets most of the points back, and
        an email to thank them.
      </p>
      <fieldset>
        <legend className="label">What did they do?</legend>
        <div className="flex flex-wrap gap-3">
          {(Object.keys(SETTLED) as SettledAs[]).map((value) => (
            <ChoiceChip
              key={value}
              name="as"
              value={value}
              required
              checked={as === value}
              onChange={() => setAs(value)}
            >
              {SETTLED[value]}
            </ChoiceChip>
          ))}
        </div>
        {loan.review?.condition === 'lost' && (
          <p className="hint">
            The book is still hidden. If there is a new copy of it, show it to
            readers again from its page.
          </p>
        )}
      </fieldset>
      <TextArea
        label="Remarks (optional)"
        name="note"
        maxLength={500}
        hint="The reader sees this on their card, and so do librarians."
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
