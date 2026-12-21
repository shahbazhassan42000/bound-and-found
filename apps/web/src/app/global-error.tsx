'use client';

import './globals.css';

/** Shown when even the header cannot be drawn. */
export default function SiteProblem({ retry }: { retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-dvh flex-col items-center justify-center px-6 text-center">
        <title>Bound and Found</title>
        <h1 className="text-[34px]">The library is not answering</h1>
        <p className="mt-4 text-[17px] text-slate">
          It should be back in a moment.
        </p>
        <button type="button" className="btn btn-solid mt-8" onClick={retry}>
          Try again
        </button>
      </body>
    </html>
  );
}
