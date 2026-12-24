import type { ManagedBook } from '@contract';
import { ConfirmButton } from './confirm-button';

interface Props {
  book: ManagedBook;
  className: string;
  /** Where to go once it is gone, if its own page is the one they are on. */
  goTo?: string;
}

/** Takes a book out of the library. There is no button while it is on loan. */
export function DeleteBook({ book, className, goTo }: Props) {
  if (book.loan) return null;
  return (
    <ConfirmButton
      label={
        <>
          Delete<span className="sr-only">: {book.title}</span>
        </>
      }
      className={className}
      question={`Delete ${book.title}?`}
      yes="Delete it"
      no="Keep it"
      method="DELETE"
      path={`/api/manage/books/${book.id}`}
      goTo={goTo}
    >
      {book.waiting > 0 &&
        'Readers have asked for this book. Their requests will be declined, and they are told by email. '}
      This cannot be undone. Past loans stay in the history.
      {book.copies > 1 && ' Other copies of it stay where they are.'}
    </ConfirmButton>
  );
}
