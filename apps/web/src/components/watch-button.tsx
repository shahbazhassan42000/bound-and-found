'use client';

import { useRouter } from 'next/navigation';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { FormProblem } from './form';

interface Props {
  bookId: number;
  watching: boolean;
}

/** Asks to be told when a book on loan is back, or takes that back. */
export function WatchButton({ bookId, watching }: Props) {
  const router = useRouter();
  const { busy, problem, run } = useAction();

  const press = () =>
    run(async () => {
      await send(watching ? 'DELETE' : 'PUT', `/api/books/${bookId}/watch`);
      router.refresh();
    });

  return (
    <>
      <button
        type="button"
        className={watching ? 'link' : 'btn btn-solid'}
        disabled={busy}
        onClick={press}
      >
        {watching ? 'Stop waiting for it' : 'Tell me when it’s back'}
      </button>
      <FormProblem problem={problem} className="mt-3" />
    </>
  );
}
