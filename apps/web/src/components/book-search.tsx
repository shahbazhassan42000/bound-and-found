import Form from 'next/form';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { BookStatus } from '@contract';
import { withQuery } from '@/lib/paths';

export const STATUS: Record<BookStatus, string> = {
  available: 'Available',
  requested: 'Requested',
  lent: 'On loan',
};

/** The status in an address, or empty when it is not one of ours. */
export const statusOf = (value: string): BookStatus | '' =>
  value in STATUS ? (value as BookStatus) : '';

interface Props {
  path: string;
  q: string;
  status: BookStatus | '';
  /** What else is being filtered on, kept when a status is picked. */
  also?: Record<string, string>;
  children?: ReactNode;
}

/** Search box and status chips. Works from the address, so links can share it. */
export function BookSearch({ path, q, status, also, children }: Props) {
  return (
    <div className="flex flex-col items-center gap-7">
      <Form
        action={path}
        role="search"
        className="flex w-full max-w-[560px] flex-wrap justify-center gap-3"
      >
        <input
          type="search"
          name="q"
          defaultValue={q}
          maxLength={100}
          dir="auto"
          aria-label="Search by a title or an author"
          placeholder="Search by a title or an author"
          className="field min-h-11 min-w-[220px] flex-1 py-1.5 text-center"
        />
        {children}
        {status && <input type="hidden" name="status" value={status} />}
        <button type="submit" className="btn btn-outline">
          Search
        </button>
      </Form>
      <nav
        aria-label="Show"
        className="flex flex-wrap justify-center gap-x-[18px] gap-y-3"
      >
        <Link
          href={withQuery(path, { q, ...also })}
          className="chip"
          aria-current={status ? undefined : 'page'}
        >
          All
        </Link>
        {Object.entries(STATUS).map(([value, label]) => (
          <Link
            key={value}
            href={withQuery(path, { q, ...also, status: value })}
            className="chip"
            aria-current={status === value ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
