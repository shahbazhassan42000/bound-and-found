'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Me } from '@contract';
import { isAtDesk } from '@/lib/paths';
import { HelpIcon } from '../icons';
import { ReaderChat } from './reader-chat';

const CORNER =
  'btn btn-solid fixed right-4 bottom-4 z-10 gap-2 shadow-lg md:right-7 md:bottom-7';

/** Help from any page, in the corner. The desk has its own page for it. */
export function HelpButton({ me }: { me: Me | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) panel.current?.querySelector('textarea')?.focus();
  }, [open]);

  const close = () => {
    setOpen(false);
    // Once the button is there again.
    requestAnimationFrame(() => button.current?.focus());
  };

  if (pathname === '/help' || isAtDesk(pathname)) return null;
  if (!me) {
    return (
      <Link href="/help" className={CORNER}>
        <HelpIcon className="size-6" />
        Help
      </Link>
    );
  }
  if (!open) {
    return (
      <button
        ref={button}
        type="button"
        className={CORNER}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <HelpIcon className="size-6" />
        Help
      </button>
    );
  }
  return (
    <div
      ref={panel}
      role="dialog"
      aria-label="Help"
      className="fixed inset-x-3 bottom-3 z-10 flex h-[min(620px,calc(100dvh-24px))] flex-col rounded-[20px] border border-burgundy bg-paper p-5 shadow-lg sm:left-auto sm:w-[400px] md:right-7 md:bottom-7"
      onKeyDown={(event) => {
        if (event.key === 'Escape') close();
      }}
    >
      <div className="flex items-baseline justify-between gap-4 border-b border-mist pb-3">
        <h2 className="mr-auto text-xl">Help</h2>
        <Link
          href="/help"
          className="link text-[15px]"
          onClick={() => setOpen(false)}
        >
          Common questions
        </Link>
        <button type="button" className="link text-[15px]" onClick={close}>
          Close
        </button>
      </div>
      <ReaderChat me={me} className="flex-1" />
    </div>
  );
}
