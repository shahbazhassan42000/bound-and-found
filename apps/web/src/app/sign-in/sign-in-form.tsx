'use client';

import Link from 'next/link';
import { Field, FormProblem, PasswordField } from '@/components/form';
import { leaveFor, send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

export function SignInForm({ next }: { next: string | null }) {
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send(
          'POST',
          '/api/auth/sign-in/email',
          Object.fromEntries(form),
        );
        // The front page knows whether to go to the catalogue or the desk.
        await leaveFor(next ?? '/');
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
  );
}
