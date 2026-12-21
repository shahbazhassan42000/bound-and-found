'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Field, FormProblem } from '@/components/form';
import { NarrowPage } from '@/components/narrow-page';
import { send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

export default function ForgotPasswordPage() {
  const { busy, problem, submit } = useAction();
  const [sentTo, setSentTo] = useState<string | null>(null);

  if (sentTo) {
    return (
      <NarrowPage title="Look in your email">
        <p role="status" className="panel text-center">
          If <bdi>{sentTo}</bdi> has an account here, a link to choose a new
          password is on its way. It works for an hour.
        </p>
        <Link href="/sign-in" className="link self-center text-[17px]">
          Back to sign in
        </Link>
      </NarrowPage>
    );
  }

  return (
    <NarrowPage
      title="Forgot your password?"
      intro="We will email you a link to choose a new one."
    >
      <title>Forgot your password? | Bound and Found</title>
      <form
        className="flex flex-col gap-6"
        onSubmit={submit(async (form) => {
          const email = String(form.get('email'));
          await send('POST', '/api/auth/request-password-reset', { email });
          setSentTo(email);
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
        <FormProblem problem={problem} />
        <button type="submit" className="btn btn-solid" disabled={busy}>
          Email me a link
        </button>
      </form>
    </NarrowPage>
  );
}
