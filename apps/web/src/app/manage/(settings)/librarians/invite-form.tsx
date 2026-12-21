'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { LibrarianInvite } from '@contract';
import { Dialog } from '@/components/dialog';
import { Field, FormProblem } from '@/components/form';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

export function InviteForm() {
  const router = useRouter();
  const { busy, problem, submit } = useAction();
  const [invite, setInvite] = useState<LibrarianInvite | null>(null);
  return (
    <>
      <form
        // A clean form once someone has been added.
        key={invite?.librarian.id}
        className="flex flex-col gap-6"
        onSubmit={submit(async (form) => {
          setInvite(
            await send<LibrarianInvite>(
              'POST',
              '/api/manage/librarians',
              Object.fromEntries(form),
            ),
          );
          router.refresh();
        })}
      >
        <Field
          label="Full name"
          name="name"
          required
          minLength={2}
          maxLength={100}
          autoComplete="off"
          problem={problem}
        />
        <Field
          label="Email"
          name="email"
          type="email"
          required
          autoComplete="off"
          problem={problem}
        />
        <FormProblem problem={problem} />
        <button
          type="submit"
          className="btn btn-solid self-start"
          disabled={busy}
        >
          Add this librarian
        </button>
      </form>
      <Invited invite={invite} onClose={() => setInvite(null)} />
    </>
  );
}

export function SendAgain({ id }: { id: string }) {
  const { busy, problem, run } = useAction();
  const [invite, setInvite] = useState<LibrarianInvite | null>(null);
  return (
    <>
      <button
        type="button"
        className="link"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const path = `/api/manage/librarians/${id}/resend`;
            setInvite(await send<LibrarianInvite>('POST', path));
          })
        }
      >
        Send a new link
      </button>
      <FormProblem problem={problem} />
      <Invited invite={invite} onClose={() => setInvite(null)} />
    </>
  );
}

/** What happened, and the link itself in case the email does not reach them. */
function Invited({
  invite,
  onClose,
}: {
  invite: LibrarianInvite | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const { librarian, inviteUrl, emailed } = invite ?? {};
  return (
    <Dialog
      open={invite !== null}
      onClose={onClose}
      title={
        <>
          <bdi>{librarian?.name}</bdi> is a librarian
        </>
      }
    >
      <p className="mt-3 text-[17px]">
        {!inviteUrl
          ? 'They already had an account, so they can sign in as they always have.'
          : emailed
            ? `We emailed ${librarian?.email} a link to set a password. If it does not arrive, give them this one.`
            : 'We could not email them, so please give them this link yourself.'}
      </p>
      {inviteUrl && (
        <>
          <input
            readOnly
            value={inviteUrl}
            aria-label="Link to set a password"
            className="field mt-5 text-[16px]"
            onFocus={(event) => event.target.select()}
          />
          <p className="hint">It works once, and for 7 days.</p>
        </>
      )}
      <div className="split mt-7">
        {inviteUrl && (
          <button
            type="button"
            className="btn btn-solid"
            onClick={() =>
              navigator.clipboard.writeText(inviteUrl).then(
                () => setCopied(true),
                () => setCopied(false),
              )
            }
          >
            <span aria-live="polite">{copied ? 'Copied' : 'Copy the link'}</span>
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
