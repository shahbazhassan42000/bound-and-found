'use client';

import { type ReactNode, useState } from 'react';
import { Dialog } from './dialog';

interface Props {
  open: boolean;
  title: ReactNode;
  /** What came of it. */
  children: ReactNode;
  /** A link for setting a password, in case the email does not reach them. */
  url?: string | null;
  onClose: () => void;
}

export function LinkDialog({ open, title, children, url, onClose }: Props) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="mt-3 text-[17px]">{children}</p>
      {url && (
        <>
          <input
            readOnly
            value={url}
            aria-label="Link to set a password"
            className="field mt-5 text-[16px]"
            onFocus={(event) => event.target.select()}
          />
          <p className="hint">It works once, and for 7 days.</p>
        </>
      )}
      <div className="split mt-7">
        {url && (
          <button
            type="button"
            className="btn btn-solid"
            onClick={() =>
              navigator.clipboard.writeText(url).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            <span aria-live="polite">
              {copied ? 'Copied' : 'Copy the link'}
            </span>
          </button>
        )}
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => {
            setCopied(false);
            onClose();
          }}
        >
          Done
        </button>
      </div>
    </Dialog>
  );
}

/** Whether they have been sent the link, or need to be given it. */
export const emailedOrNot = (emailed: boolean, email: string) =>
  emailed
    ? `We emailed ${email} a link to choose a password. If it does not arrive, give them this one.`
    : 'We could not email them, so please give them this link yourself.';
