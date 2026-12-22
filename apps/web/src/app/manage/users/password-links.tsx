'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PasswordLink, UserAccount } from '@contract';
import { Dialog } from '@/components/dialog';
import { Field, FormProblem } from '@/components/form';
import { emailedOrNot, LinkDialog } from '@/components/link-dialog';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

/** Makes an account for someone, who then chooses their own password. */
export function AddReader({ cities }: { cities: string[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<PasswordLink | null>(null);
  return (
    <>
      <button
        type="button"
        className="btn btn-solid"
        onClick={() => setOpen(true)}
      >
        Add a reader
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Add a reader">
        <AddReaderForm
          cities={cities}
          onAdded={(link) => {
            setOpen(false);
            setAdded(link);
            router.refresh();
          }}
          onLeave={() => setOpen(false)}
        />
      </Dialog>
      <LinkDialog
        open={added !== null}
        title={
          <>
            <bdi>{added?.user.name}</bdi> is in the club
          </>
        }
        url={added?.url}
        onClose={() => setAdded(null)}
      >
        {added && emailedOrNot(added.emailed, added.user.email)}
      </LinkDialog>
    </>
  );
}

function AddReaderForm({
  cities,
  onAdded,
  onLeave,
}: {
  cities: string[];
  onAdded: (link: PasswordLink) => void;
  onLeave: () => void;
}) {
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="mt-3 flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        onAdded(
          await send<PasswordLink>(
            'POST',
            '/api/manage/users',
            Object.fromEntries(form),
          ),
        );
      })}
    >
      <p className="text-[17px]">
        We email them a link to choose their own password.
      </p>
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
      <Field
        label="The city they live in"
        name="city"
        required
        minLength={2}
        maxLength={60}
        list="reader-cities"
        autoComplete="off"
        problem={problem}
      />
      <datalist id="reader-cities">
        {cities.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <FormProblem problem={problem} />
      <div className="split">
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Add this reader
        </button>
        <button type="button" className="btn btn-outline" onClick={onLeave}>
          Go back
        </button>
      </div>
    </form>
  );
}

/** For someone who has lost their password, or never chose one. */
export function SendPasswordLink({ person }: { person: UserAccount }) {
  const { busy, problem, run } = useAction();
  const [link, setLink] = useState<PasswordLink | null>(null);
  const isNew = person.status === 'invited';
  return (
    <>
      <button
        type="button"
        className="link"
        disabled={busy}
        onClick={() =>
          run(async () => {
            const path = `/api/manage/users/${person.id}/password-link`;
            setLink(await send<PasswordLink>('POST', path));
          })
        }
      >
        {isNew ? 'Send a new link' : 'Reset password'}
      </button>
      <FormProblem problem={problem} />
      <LinkDialog
        open={link !== null}
        title={
          <>
            A password for <bdi>{person.name}</bdi>
          </>
        }
        url={link?.url}
        onClose={() => setLink(null)}
      >
        {link && emailedOrNot(link.emailed, person.email)}
        {!isNew && ' Nothing changes until they use it.'}
      </LinkDialog>
    </>
  );
}
