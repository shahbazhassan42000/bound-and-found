'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SignInOptions } from '@contract';
import { CheckYourEmail } from '@/components/check-your-email';
import { Field, FormProblem, PasswordField } from '@/components/form';
import { NarrowPage, Notice } from '@/components/narrow-page';
import { WithGoogle, WithSaml } from '@/components/other-ways-in';
import { withQuery } from '@/lib/paths';
import { signIn } from '@/lib/sign-in';
import { useAction } from '@/lib/use-action';

interface Props {
  next: string | null;
  options: SignInOptions;
  /** Why they are here, if something brought them. */
  notice: string | null;
}

/** The form, or a word about the email for whoever has yet to open theirs. */
export function SignIn({ next, options, notice }: Props) {
  const { busy, problem, submit } = useAction();
  const [unconfirmed, setUnconfirmed] = useState<{
    email: string;
    password: string;
  } | null>(null);

  if (unconfirmed) {
    const { email, password } = unconfirmed;
    return (
      <CheckYourEmail
        email={email}
        onAgain={() => signIn(email, password, next)}
        onBack={() => setUnconfirmed(null)}
      />
    );
  }

  return (
    <NarrowPage title="Sign in">
      {notice && <Notice>{notice}</Notice>}
      <WithGoogle options={options} next={next}>
        Sign in with Google
      </WithGoogle>
      <form
        className="flex flex-col gap-6"
        onSubmit={submit(async (form) => {
          const email = String(form.get('email')).trim();
          const password = String(form.get('password'));
          await signIn(email, password, next);
          setUnconfirmed({ email, password });
        })}
      >
        <Field
          label="Email"
          name="email"
          type="email"
          required
          autoComplete="email"
          problem={problem}
        />
        <PasswordField
          label="Password"
          name="password"
          autoComplete="current-password"
          problem={problem}
        />
        <FormProblem problem={problem} />
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Sign in
        </button>
        <Link href="/forgot-password" className="link self-center text-[17px]">
          Forgot your password?
        </Link>
      </form>
      <WithSaml options={options} next={next} />
      <p className="text-center text-[17px]">
        New here?{' '}
        <Link href={withQuery('/sign-up', { next })} className="link">
          Join the club
        </Link>
      </p>
    </NarrowPage>
  );
}
