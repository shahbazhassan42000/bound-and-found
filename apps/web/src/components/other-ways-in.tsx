'use client';

import { useState } from 'react';
import type { SignInOptions } from '@contract';
import { leaveFor, send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';
import { Field, FormProblem } from './form';

/** Google, and SAML for organisations the club has set up. */
export function OtherWaysIn({
  options,
  next,
}: {
  options: SignInOptions;
  next: string | null;
}) {
  const [bySaml, setBySaml] = useState(false);
  const { busy, problem, run, submit } = useAction();
  if (!options.google && !options.sso) return null;

  // They come back to the sign-in page, which sends them on, or says what went
  // wrong on the way.
  const back = next ? `/sign-in?next=${encodeURIComponent(next)}` : '/sign-in';
  const goThrough = async (path: string, choice: object) => {
    const { url } = await send<{ url: string }>('POST', path, {
      ...choice,
      callbackURL: back,
      errorCallbackURL: back,
    });
    await leaveFor(url);
  };

  return (
    <div className="flex flex-col gap-5 border-t border-mist pt-7">
      {options.google && (
        <button
          type="button"
          className="btn btn-outline"
          disabled={busy}
          onClick={() =>
            run(() =>
              goThrough('/api/auth/sign-in/social', { provider: 'google' }),
            )
          }
        >
          Continue with Google
        </button>
      )}
      {options.sso && !bySaml && (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => setBySaml(true)}
        >
          Use my organisation’s sign-in
        </button>
      )}
      {options.sso && bySaml && (
        <form
          className="flex flex-col gap-5"
          onSubmit={submit((form) =>
            goThrough('/api/auth/sign-in/sso', { email: form.get('email') }),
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
          <button type="submit" className="btn btn-solid" disabled={busy}>
            Continue
          </button>
        </form>
      )}
      <FormProblem problem={problem} />
    </div>
  );
}
