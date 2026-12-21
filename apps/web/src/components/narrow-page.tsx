import type { ReactNode } from 'react';

/** A page that is mostly one form. */
export function NarrowPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-[500px] px-6 pt-12 pb-24">
      <h1 className="text-center text-[30px]">{title}</h1>
      {intro && (
        <p className="mt-3 text-center text-[17px] text-slate">{intro}</p>
      )}
      <div className="mt-9 flex flex-col gap-8">{children}</div>
    </div>
  );
}

/** Something to say above a form, such as why they are here. */
export const Notice = ({ children }: { children: ReactNode }) => (
  <p role="status" className="card text-center text-[17px]">
    {children}
  </p>
);
