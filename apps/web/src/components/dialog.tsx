'use client';

import { type ReactNode, useEffect, useId, useRef } from 'react';

interface Props {
  open: boolean;
  /** Called when they press Escape or go back. Buttons inside do their own. */
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
}

/** A question on top of the page. The browser keeps the focus inside it. */
export function Dialog({ open, onClose, title, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={onClose}
    >
      {open && (
        <>
          <h2 id={titleId} className="text-2xl leading-snug">
            {title}
          </h2>
          {children}
        </>
      )}
    </dialog>
  );
}
