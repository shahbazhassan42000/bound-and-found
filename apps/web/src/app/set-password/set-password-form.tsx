'use client';

import Link from 'next/link';
import { FormProblem, PasswordField } from '@/components/form';
import { leaveFor, send } from '@/lib/client-api';
import { useAction } from '@/lib/use-action';

export function SetPasswordForm({ token }: { token: string }) {
  const { busy, problem, submit } = useAction();
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={submit(async (form) => {
        await send('POST', '/api/auth/reset-password', {
          newPassword: form.get('newPassword'),
          token,
        });
        await leaveFor('/sign-in?ready');
      })}
    >
      <PasswordField
        label="New password"
        name="newPassword"
        minLength={8}
        autoComplete="new-password"
        hint="At least 8 characters."
        problem={problem}
      />
      <FormProblem problem={problem} />
      <button type="submit" className="btn btn-solid" disabled={busy}>
        Save my password
      </button>
      <Link href="/forgot-password" className="link self-center text-[17px]">
        Get a new link
      </Link>
    </form>
  );
}
