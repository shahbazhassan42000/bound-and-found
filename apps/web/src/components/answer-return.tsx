'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { OwnerReturn } from '@contract';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { Dialog } from './dialog';
import { FormProblem, TextArea } from './form';

/** An owner saying whether their book came back as a librarian wrote. */
export function AnswerReturn({ returned }: { returned: OwnerReturn }) {
  const router = useRouter();
  const { busy, problem, run } = useAction();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const { answer, book } = returned;
  const agree = () =>
    run(async () => {
      await send('POST', `/api/owned-returns/${returned.requestId}`, {
        agrees: true,
      });
      router.refresh();
    });

  return (
    <div className="mt-4">
      {answer && (
        <p className="mb-3">
          {answer.agrees
            ? 'You said this is right. Thank you.'
            : 'You said this is not right. A librarian will look again, and we will email you.'}
        </p>
      )}
      <div className="flex flex-wrap gap-x-6 gap-y-3">
        {!answer?.agrees && (
          <button
            type="button"
            className={answer ? 'link' : 'btn btn-solid'}
            disabled={busy}
            onClick={agree}
          >
            {answer ? 'It is right after all' : 'Yes, that is right'}
          </button>
        )}
        {answer?.agrees !== false && (
          <button
            type="button"
            className={answer ? 'link' : 'btn btn-outline'}
            onClick={() => setOpen(true)}
          >
            {answer ? 'It is not right after all' : 'No, it is not right'}
          </button>
        )}
      </div>
      <FormProblem problem={problem} className="mt-2" />
      <Dialog
        open={open}
        onClose={close}
        title={
          <>
            What is wrong with <bdi>{book.title}</bdi>?
          </>
        }
      >
        <DisagreeForm returned={returned} onClose={close} />
      </Dialog>
    </div>
  );
}

function DisagreeForm({
  returned,
  onClose,
}: {
  returned: OwnerReturn;
  onClose: () => void;
}) {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send('POST', `/api/owned-returns/${returned.requestId}`, {
          agrees: false,
          note: form.get('note'),
        });
        onClose();
        router.refresh();
      })}
    >
      <TextArea
        label="Tell the librarians"
        name="note"
        required
        maxLength={500}
        hint="Such as a torn page they did not mention. Only librarians see this."
        problem={problem}
      />
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Send it
        </button>
        <button type="button" className="btn btn-outline" onClick={onClose}>
          Go back
        </button>
      </div>
    </form>
  );
}
