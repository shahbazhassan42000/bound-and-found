'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { Me } from '@contract';
import { send } from '@/lib/client-api';
import { goToGoogle } from '@/lib/google';
import { useAction } from '@/lib/use-action';
import { ConfirmButton } from './confirm-button';
import { FormProblem, PasswordField, Saved } from './form';
import { GoogleButton } from './google-button';
import { SignOut } from './sign-out';

interface Props {
  me: Me;
  /** The page this is on, to come back to from Google. */
  path: string;
  /** Whether the club has set up signing in with Google. */
  google: boolean;
}

/** Email, the ways to sign in, and signing out. */
export const AccountDetails = ({ me, path, google }: Props) => (
  <div className="flex flex-col gap-10">
    <Email me={me} />
    <div>
      <p className="label">Password</p>
      {me.hasPassword ? <PasswordForm /> : <FirstPassword email={me.email} />}
    </div>
    {google && <Google me={me} path={path} />}
    <SignOut className="btn btn-outline self-start" />
  </div>
);

const Email = ({ me }: { me: Me }) => (
  <div>
    <p className="label">Email</p>
    <p className="text-[18px] break-all">{me.email}</p>
    <p className="hint">
      {me.role === 'reader' ? (
        'We always write to you here when a request is answered, when a book is due back, and if it is late.'
      ) : (
        <>
          Every library email comes here to begin with. Turn off any you do not
          want under{' '}
          <Link href="/manage/alerts" className="link">
            Email alerts
          </Link>
          .
        </>
      )}
    </p>
  </div>
);

function Google({ me, path }: { me: Me; path: string }) {
  return (
    <div>
      <p className="label">Google</p>
      {me.hasGoogle ? (
        <>
          <p className="text-[17px]">
            Your Google account is connected, so you can sign in with it.
          </p>
          {me.hasPassword ? (
            <div className="mt-2 text-[17px]">
              <ConfirmButton
                label="Disconnect it"
                question="Disconnect your Google account?"
                yes="Disconnect it"
                no="Keep it"
                method="DELETE"
                path="/api/me/google"
              >
                You can still sign in with your email and password. What we
                added to your profile from Google stays there.
              </ConfirmButton>
            </div>
          ) : (
            <p className="hint">
              To disconnect it, set a password first. You need one way to sign
              in.
            </p>
          )}
        </>
      ) : (
        <>
          <p className="mb-4 text-[17px]">
            Connect your Google account and you can sign in with it. If you have
            no photo here yet, we add the one you have there.
          </p>
          <GoogleButton onGo={() => goToGoogle(path, 'connected')}>
            Connect my Google account
          </GoogleButton>
        </>
      )}
    </div>
  );
}

/** For someone who has only ever come in through Google or SAML. */
function FirstPassword({ email }: { email: string }) {
  const { busy, problem, run } = useAction();
  const [sent, setSent] = useState(false);
  return (
    <>
      <p className="text-[17px]">
        You do not have one yet. With a password, you can also sign in with your
        email.
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-4 text-[17px]">
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await send('POST', '/api/auth/request-password-reset', { email });
              setSent(true);
            })
          }
        >
          Email me a link to set one
        </button>
        <Saved shown={sent}>Sent. Look in your email.</Saved>
      </p>
      <FormProblem problem={problem} className="mt-2" />
    </>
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
