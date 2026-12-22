'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { MyRequest } from '@contract';
import { send } from '@/lib/client-api';
import { clubDay, laterDay, pastDue, spokenDate } from '@/lib/dates';
import { useAction } from '@/lib/use-action';
import { Dialog } from './dialog';
import { Field, FormProblem, TextArea } from './form';

/** A reader asking to keep a book past the day it is due. */
export function AskForMoreTime({ request }: { request: MyRequest }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // A book lent for a whole year cannot be asked for beyond that yet.
  const dates = request.dueAt && pastDue(request.dueAt);
  if (!dates || dates.min > dates.max) return null;
  return (
    <>
      <button type="button" className="link" onClick={() => setOpen(true)}>
        Ask for more time
      </button>
      <Dialog
        open={open}
        onClose={close}
        title={
          <>
            More time with <bdi>{request.book.title}</bdi>
          </>
        }
      >
        {request.dueAt && (
          <MoreTimeForm
            path={`/api/requests/${request.id}/more-time`}
            dueAt={request.dueAt}
            overdue={request.overdue}
            onClose={close}
          />
        )}
      </Dialog>
    </>
  );
}

const TWO_WEEKS = 14;

function MoreTimeForm({
  path,
  dueAt,
  overdue,
  onClose,
}: {
  path: string;
  dueAt: string;
  overdue: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const { min, max } = pastDue(dueAt);
  const inTwoWeeks = laterDay(
    clubDay(TWO_WEEKS, new Date(dueAt)),
    clubDay(TWO_WEEKS),
  );
  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send('POST', path, Object.fromEntries(form));
        onClose();
        router.refresh();
      })}
    >
      <p className="text-[17px]">
        It {overdue ? 'was' : 'is'} due back on {spokenDate(dueAt)}. That stays
        the date until a librarian answers, and we will email you when they do.
      </p>
      <Field
        label="Keep it until"
        name="dueOn"
        type="date"
        required
        min={min}
        max={max}
        defaultValue={inTwoWeeks < max ? inTwoWeeks : max}
        problem={problem}
      />
      <TextArea
        label="Say why (optional)"
        name="note"
        maxLength={500}
        hint="The librarians will see this."
        problem={problem}
      />
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Ask for more time
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Go back
        </button>
      </div>
    </form>
  );
}
