'use client';

import { useEffect, useEffectEvent } from 'react';
import { copiedPicture, pastedPicture } from '@/lib/clipboard';
import { type OnPicture, usePicture } from '@/lib/use-picture';
import { FormProblem } from './form';

/**
 * Takes a picture they have copied, such as from an image search. The button
 * asks the browser for it. Ctrl and V works anywhere on the page.
 */
export function PasteButton({ onPicture }: { onPicture: OnPicture }) {
  const { busy, problem, take } = usePicture(onPicture);

  const onPaste = useEffectEvent((event: ClipboardEvent) => {
    const picture = pastedPicture(event);
    if (!picture) return;
    event.preventDefault();
    void take(picture);
  });

  useEffect(() => {
    const listen = (event: ClipboardEvent) => onPaste(event);
    document.addEventListener('paste', listen);
    return () => document.removeEventListener('paste', listen);
  }, []);

  return (
    <div>
      <button
        type="button"
        className="btn btn-outline"
        disabled={busy}
        onClick={() => take(copiedPicture)}
      >
        {busy ? 'Preparing your picture…' : 'Paste a picture'}
      </button>
      <FormProblem problem={problem} className="mt-2 max-w-[420px]" />
    </div>
  );
}
