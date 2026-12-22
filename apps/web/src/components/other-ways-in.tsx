'use client';

import { useState } from 'react';
import type { SignInOptions } from '@contract';
import { signInThrough } from '@/lib/sign-in';
import { useAction } from '@/lib/use-action';
import { Field, FormProblem } from './form';
import { GoogleButton } from './google-button';

interface Props {
  options: SignInOptions;
  next: string | null;
}

/** The quickest way in, for the top of the page. */
export const WithGoogle = ({
  options,
  next,
  children,
}: Props & { children: string }) =>
  options.google && (
    <div>
      <GoogleButton
        className="w-full"
        onGo={() =>
          signInThrough(
            '/api/auth/sign-in/social',
            { provider: 'google' },
            next,
          )
        }
      >
        {children}
      </GoogleButton>
      <p className="mt-7 flex items-center gap-4 text-[17px] text-slate before:h-px before:flex-1 before:bg-mist after:h-px after:flex-1 after:bg-mist">
        or with your email
      </p>
    </div>
  );

/** SAML, for people at an organisation that the club has set up. */
export function WithSaml({ options, next }: Props) {
  const [open, setOpen] = useState(false);
  const { busy, problem, submit } = useAction();
  if (!options.sso) return null;
  return (
    <div className="flex flex-col border-t border-mist pt-7">
      {open ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={submit((form) =>
            signInThrough(
              '/api/auth/sign-in/sso',
              { email: form.get('email') },
              next,
            ),
          )}
        >
          <Field
            label="Your work or university email"
            name="email"
            type="email"
            required
            autoFocus
            autoComplete="email"
            hint="We will send you to your organisation’s own sign-in page."
            problem={problem}
          />
          <FormProblem problem={problem} />
          <button type="submit" className="btn btn-solid" disabled={busy}>
            Continue
          </button>
        </form>
      ) : (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => setOpen(true)}
        >
          Use my organisation’s sign-in
        </button>
      )}
    </div>
  );
}
