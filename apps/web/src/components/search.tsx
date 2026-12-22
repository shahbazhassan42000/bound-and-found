import Form from 'next/form';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { withQuery } from '@/lib/paths';

interface Props {
  path: string;
  /** What can be typed in the box. */
  prompt: string;
  q: string;
  /** The chips below it, of which one can be on. */
  filter: { name: string; value: string; choices: Record<string, string> };
  /** What else is being filtered on, kept when a chip is picked. */
  also?: Record<string, string>;
  children?: ReactNode;
}

/** A search box and chips. Works from the address, so links can share it. */
export function Search({ path, prompt, q, filter, also, children }: Props) {
  const { name, value: chosen, choices } = filter;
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
          aria-label={prompt}
          placeholder={prompt}
          className="field min-h-11 min-w-[220px] flex-1 py-1.5 text-center"
        />
        {children}
        {chosen && <input type="hidden" name={name} value={chosen} />}
        <button type="submit" className="btn btn-outline">
          Search
        </button>
      </Form>
      <nav
        aria-label="Show"
        className="flex flex-wrap justify-center gap-x-[18px] gap-y-3"
      >
        {Object.entries({ '': 'All', ...choices }).map(([value, label]) => (
          <Link
            key={value}
            href={withQuery(path, { q, ...also, [name]: value })}
            className="chip"
            aria-current={chosen === value ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
