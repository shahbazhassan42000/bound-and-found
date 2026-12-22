'use client';

import { useState } from 'react';
import { useAction } from '@/lib/use-action';
import { FormProblem, Saved } from './form';
import { NarrowPage } from './narrow-page';

interface Props {
  email: string;
  /** Sends the link again. */
  onAgain: () => Promise<unknown>;
  onBack: () => void;
}

/** Takes the place of a form, once a link has gone to the address on it. */
export function CheckYourEmail({ email, onAgain, onBack }: Props) {
  const { busy, problem, run } = useAction();
  const [again, setAgain] = useState(false);
  return (
    <NarrowPage title="Check your email">
      <p
        ref={focusOnArrival}
        tabIndex={-1}
        className="panel text-center wrap-anywhere"
      >
        We sent a link to <bdi>{email}</bdi>. Open it to confirm that the
        address is yours, and you are in. It works for 3 days.
      </p>
      <div className="flex flex-col items-center gap-4 text-center text-[17px]">
        <p className="text-slate">
          It can take a minute. If you cannot find it, look in your spam folder.
        </p>
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy}
          onClick={() =>
            run(async () => {
              setAgain(false);
              await onAgain();
              setAgain(true);
            })
          }
        >
          Send it again
        </button>
        <Saved shown={again}>We sent it again</Saved>
        <FormProblem problem={problem} />
        <button type="button" className="link" onClick={onBack}>
          Use another address
        </button>
      </div>
    </NarrowPage>
  );
}

/** The form they were on has gone, so this is read out in its place. */
const focusOnArrival = (words: HTMLParagraphElement | null) => words?.focus();
