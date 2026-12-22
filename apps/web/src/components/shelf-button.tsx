'use client';

import { useRouter } from 'next/navigation';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { FormProblem } from './form';

interface Props {
  book: { id: number; title: string; hidden: boolean };
  className: string;
}

/** Keeps a book from readers, or lets them see it again. */
export function ShelfButton({ book, className }: Props) {
  const router = useRouter();
  const { busy, problem, run } = useAction();

  const press = () =>
    run(async () => {
      await send('PUT', `/api/manage/books/${book.id}/hidden`, {
        hidden: !book.hidden,
      });
      router.refresh();
    });

  return (
    <>
      <button
        type="button"
        className={className}
        disabled={busy}
        onClick={press}
      >
        {book.hidden ? 'Show to readers' : 'Hide from readers'}
        <span className="sr-only">: {book.title}</span>
      </button>
      <FormProblem problem={problem} />
    </>
  );
}
