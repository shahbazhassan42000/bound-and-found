'use client';

import { useRouter } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { Dialog } from './dialog';
import { FormProblem } from './form';

interface Props {
  /** The button on the page. */
  label: ReactNode;
  className?: string;
  question: string;
  children?: ReactNode;
  yes: string;
  no: string;
  method: 'POST' | 'DELETE';
  path: string;
  /** Where to go once it is done, if not back to the same page. */
  goTo?: string;
}

/** A button for something that is awkward to undo, so it asks first. */
export function ConfirmButton(props: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { busy, problem, run } = useAction();

  const agree = () =>
    run(async () => {
      await send(props.method, props.path);
      setOpen(false);
      if (props.goTo) router.push(props.goTo);
      router.refresh();
    });

  return (
    <>
      <button
        type="button"
        className={props.className ?? 'link'}
        onClick={() => setOpen(true)}
      >
        {props.label}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={<bdi>{props.question}</bdi>}
      >
        {props.children && (
          <div className="mt-3 text-[17px]">{props.children}</div>
        )}
        <FormProblem problem={problem} className="mt-3" />
        <div className="split mt-7">
          <button
            type="button"
            className="btn btn-solid"
            disabled={busy}
            onClick={agree}
          >
            {props.yes}
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => setOpen(false)}
          >
            {props.no}
          </button>
        </div>
      </Dialog>
    </>
  );
}
