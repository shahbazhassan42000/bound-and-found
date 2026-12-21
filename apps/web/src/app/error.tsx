'use client';

/** Something on the page could not be loaded. The header still works. */
export default function PageProblem({ retry }: { retry: () => void }) {
  return (
    <div className="mx-auto flex max-w-[560px] flex-col items-center px-6 pt-20 pb-24 text-center">
      <h1 className="text-[34px]">This page did not load</h1>
      <p className="mt-4 text-[17px] text-slate">
        The library is not answering at the moment. Give it a few seconds.
      </p>
      <button type="button" className="btn btn-solid mt-8" onClick={retry}>
        Try again
      </button>
    </div>
  );
}
