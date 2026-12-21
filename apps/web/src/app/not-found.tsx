import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Not on the shelf' };

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-[560px] flex-col items-center px-6 pt-20 pb-24 text-center">
      <h1 className="text-[34px]">That is not on the shelf</h1>
      <p className="mt-4 text-[17px] text-slate">
        It may have been moved, taken down, or belong to another city.
      </p>
      <Link href="/" className="btn btn-solid mt-8">
        Back to the library
      </Link>
    </div>
  );
}
