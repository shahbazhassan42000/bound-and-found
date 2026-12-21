'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Me } from '@contract';
import { leaveFor, send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { FormProblem, PasswordField, Saved } from './form';

/** Email, password and signing out. */
export function AccountDetails({ me, path }: { me: Me; path: string }) {
  const { busy, run } = useAction();
  return (
    <div className="flex flex-col gap-10">
      <Email me={me} path={path} />
      {me.hasPassword && <PasswordForm />}
      <button
        type="button"
        className="btn btn-outline self-start"
        disabled={busy}
        onClick={() =>
          run(async () => {
            await send('POST', '/api/auth/sign-out', {});
            await leaveFor('/');
          })
        }
      >
        Sign out
      </button>
    </div>
  );
}

function Email({ me, path }: { me: Me; path: string }) {
  const { busy, problem, run } = useAction();
  const [sent, setSent] = useState(false);
  return (
    <div>
      <p className="label">Email</p>
      <p className="text-[18px]">{me.email}</p>
      <p className="hint">
        {me.role === 'reader' ? (
          'We always write to you here when a request is answered, when a book is due back, and if it is late.'
        ) : (
          <>
            Every library email comes here to begin with. Turn off any you do
            not want under{' '}
            <Link href="/manage/alerts" className="link">
              Email alerts
            </Link>
            .
          </>
        )}
      </p>
      {!me.emailVerified && (
        <div className="card mt-3 text-[17px]">
          <p>
            Confirm this address, so we know our emails about your books reach
            you.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await send('POST', '/api/auth/send-verification-email', {
                    email: me.email,
                    callbackURL: path,
                  });
                  setSent(true);
                })
              }
            >
              Email me the link again
            </button>
            <Saved shown={sent}>Sent. Look in your email.</Saved>
          </div>
          <FormProblem problem={problem} className="mt-2" />
        </div>
      )}
    </div>
  );
}

function PasswordForm() {
  const { busy, problem, submit } = useAction();
  const [open, setOpen] = useState(false);
  const [closed, setClosed] = useState<'saved' | 'unchanged' | null>(null);

  const close = (how: 'saved' | 'unchanged') => {
    setOpen(false);
    setClosed(how);
  };

  return (
    <div>
      {open ? (
        <form
          className="flex flex-col gap-6"
          onSubmit={submit(async (form) => {
            await send('POST', '/api/auth/change-password', {
              ...Object.fromEntries(form),
              // Whoever else is signed in as them is signed out.
              revokeOtherSessions: true,
            });
            close('saved');
          })}
        >
          <PasswordField
            label="Current password"
            name="currentPassword"
            autoComplete="current-password"
            autoFocus
            problem={problem}
          />
          <PasswordField
            label="New password"
            name="newPassword"
            minLength={8}
            autoComplete="new-password"
            hint="At least 8 characters."
            problem={problem}
          />
          <FormProblem problem={problem} />
          <div className="split">
            <button type="submit" className="btn btn-solid" disabled={busy}>
              Save my password
            </button>
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => close('unchanged')}
            >
              Go back
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="link text-[17px]"
          // Back to where they were, once the form has gone.
          autoFocus={closed !== null}
          onClick={() => {
            setOpen(true);
            setClosed(null);
          }}
        >
          Change my password
        </button>
      )}
      <p>
        <Saved shown={closed === 'saved'}>Your new password is saved</Saved>
      </p>
    </div>
  );
}
