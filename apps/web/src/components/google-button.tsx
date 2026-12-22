'use client';

import { useAction } from '@/lib/use-action';
import { FormProblem } from './form';
import { GoogleIcon } from './icons';

interface Props {
  children: string;
  className?: string;
  /** Leaves for Google, so it only comes back if that did not work. */
  onGo: () => Promise<never>;
}

export function GoogleButton({ children, className = '', onGo }: Props) {
  const { busy, problem, run } = useAction();
  return (
    <>
      <button
        type="button"
        className={`btn btn-outline gap-3 ${className}`}
        disabled={busy}
        onClick={() => run(onGo)}
      >
        <GoogleIcon className="size-5 shrink-0" />
        {children}
      </button>
      <FormProblem problem={problem} className="mt-2" />
    </>
  );
}
