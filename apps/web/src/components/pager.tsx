import Link from 'next/link';

interface Props {
  page: number;
  total: number;
  perPage: number;
  hrefFor: (page: number) => string;
}

export function Pager({ page, total, perPage, hrefFor }: Props) {
  const pages = Math.ceil(total / perPage);
  if (pages <= 1) return null;
  return (
    <nav
      aria-label="Pages"
      className="mt-14 flex items-center justify-center gap-6 text-[17px]"
    >
      {page > 1 && (
        <Link href={hrefFor(page - 1)} className="link" rel="prev">
          Previous
        </Link>
      )}
      <span className="text-slate">
        Page {page} of {pages}
      </span>
      {page < pages && (
        <Link href={hrefFor(page + 1)} className="link" rel="next">
          Next
        </Link>
      )}
    </nav>
  );
}

/** The page number in an address. Anything odd means the first. */
export function pageOf(value: string): number {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page <= 1000 ? page : 1;
}
