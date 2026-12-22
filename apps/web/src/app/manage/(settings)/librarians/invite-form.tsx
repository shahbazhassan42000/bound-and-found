'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { LibrarianInvite } from '@contract';
import { Field, FormProblem } from '@/components/form';
import { emailedOrNot, LinkDialog } from '@/components/link-dialog';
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
const Invited = ({
  invite,
  onClose,
}: {
  invite: LibrarianInvite | null;
  onClose: () => void;
}) => (
  <LinkDialog
    open={invite !== null}
    onClose={onClose}
    title={
      <>
        <bdi>{invite?.librarian.name}</bdi> is a librarian
      </>
    }
    url={invite?.inviteUrl}
  >
    {invite?.inviteUrl
      ? emailedOrNot(invite.emailed, invite.librarian.email)
      : 'They already had an account, so they can sign in as they always have.'}
  </LinkDialog>
);
