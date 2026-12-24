'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { MyRequest } from '@contract';
import { send } from '@/lib/client-api';
import { clubDay } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { Dialog } from './dialog';
import { Field, FormProblem } from './form';
import { LoanPhotos } from './loan-photos';

/**
 * A reader saying they gave a book back. It stays on loan to them until a
 * librarian checks with the owner.
 */
export function GiveBack({ request }: { request: MyRequest }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-outline"
        onClick={() => setOpen(true)}
      >
        I’ve given it back
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={
          <>
            Have you given back <bdi>{request.book.title}</bdi>?
          </>
        }
      >
        <p className="mt-3 text-[17px]">
          A photo of the book as you gave it back shows what state it was in.
        </p>
        <LoanPhotos
          loanId={request.id}
          photos={request.photos}
          add="back"
          className="mt-3"
        />
        <GiveBackForm request={request} onClose={close} />
      </Dialog>
    </>
  );
}

function GiveBackForm({
  request,
  onClose,
}: {
  request: MyRequest;
  onClose: () => void;
}) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const { book, moreTime, respondedAt } = request;
  return (
    <form
      className="mt-6 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send(
          'POST',
          `/api/requests/${request.id}/given-back`,
          Object.fromEntries(form),
        );
        onClose();
        router.refresh();
      })}
    >
      <div className="flex flex-col gap-2 text-[17px]">
        <p>
          A librarian will check with <bdi>{book.ownerName}</bdi>, then put it
          back on the shelf. Until then it stays on loan to you, but we stop
          sending reminders about it.
        </p>
        {moreTime?.status === 'pending' && (
          <p>Your request for more time will be cancelled.</p>
        )}
      </div>
      <Field
        label="Which day did you give it back?"
        name="returnedOn"
        type="date"
        required
        min={respondedAt ? clubDay(0, new Date(respondedAt)) : undefined}
        max={clubDay()}
        defaultValue={clubDay()}
        problem={problem}
      />
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Yes, I gave it back
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Not yet
        </button>
      </div>
    </form>
  );
}
